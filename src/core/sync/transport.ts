import { AppError } from '../errors';

export type Connection = { url: string; key: string };

export type FetchFn = (
  url: string,
  init: {
    method: 'POST';
    body: string;
    headers: Record<string, string>;
    signal: AbortSignal;
  },
) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

const CONN_RE = /^(https:\/\/script\.google\.com\/[^\s#]+\/exec)#([A-Za-z0-9_-]{16,})$/;

/** Mã kết nối `<url …/exec>#<key>`; sai dạng → null. */
export function parseConnection(code: string): Connection | null {
  const m = CONN_RE.exec(String(code ?? '').trim());
  return m ? { url: m[1], key: m[2] } : null;
}

export const DEFAULT_TIMEOUT_MS = 100_000;
const GZIP_OVER = 2048;
const SCRIPT_ERRORS = new Set(['auth', 'busy', 'conflict', 'need_backup']);

function toB64(u8: Uint8Array): string {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) {
    s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

async function gzipB64(text: string): Promise<string> {
  const cs = new CompressionStream('gzip');
  const w = cs.writable.getWriter();
  // Lỗi ghi/đóng cũng làm hỏng luồng đọc bên dưới: bắt ở đó, ở đây chỉ chặn từ chối không ai nghe.
  w.write(new TextEncoder().encode(text)).catch(() => undefined);
  w.close().catch(() => undefined);
  return toB64(new Uint8Array(await new Response(cs.readable).arrayBuffer()));
}

/**
 * Gọi Apps Script: POST chữ thuần (tránh preflight), luôn kèm khóa; gói lớn được nén.
 * Mọi lỗi thành `AppError` mã `sync.*`.
 */
export async function callScript(
  conn: Connection,
  body: object,
  opts: { fetch: FetchFn; timeoutMs?: number; gzip?: boolean },
): Promise<Record<string, unknown>> {
  const ms = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const ctl = new AbortController();
  let timedOut = false;
  const timeoutError = (): AppError =>
    new AppError('sync.timeout', `Hết ${Math.round(ms / 1000)} giây chờ`);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const guard = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      reject(timeoutError());
      ctl.abort();
    }, ms);
  });
  guard.catch(() => undefined);

  let text: string;
  try {
    let payload = JSON.stringify({ ...body, key: conn.key });
    if (
      opts.gzip !== false &&
      payload.length > GZIP_OVER &&
      typeof globalThis.CompressionStream === 'function'
    ) {
      payload = JSON.stringify({ key: conn.key, gz: await gzipB64(JSON.stringify(body)) });
    }
    let res: Awaited<ReturnType<FetchFn>>;
    try {
      res = await Promise.race([
        opts.fetch(conn.url, {
          method: 'POST',
          body: payload,
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          signal: ctl.signal,
        }),
        guard,
      ]);
    } catch (e) {
      if (timedOut) throw timeoutError();
      throw new AppError('sync.network', e instanceof Error ? e.message : String(e));
    }
    if (!res.ok) {
      const code = res.status === 401 || res.status === 403 ? 'sync.auth' : 'sync.network';
      throw new AppError(code, `HTTP ${res.status}`);
    }
    try {
      text = await Promise.race([res.text(), guard]);
    } catch (e) {
      if (timedOut) throw timeoutError();
      throw new AppError('sync.network', e instanceof Error ? e.message : String(e));
    }
  } finally {
    clearTimeout(timer);
  }

  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    throw new AppError('sync.script', 'Nội dung trả về không đọc được');
  }
  if (typeof j !== 'object' || j === null || Array.isArray(j)) {
    throw new AppError('sync.script', 'Nội dung trả về không đọc được');
  }
  const r = j as Record<string, unknown>;
  if (r.ok !== true) {
    const err = typeof r.error === 'string' ? r.error : '';
    if (SCRIPT_ERRORS.has(err)) throw new AppError(`sync.${err}`);
    throw new AppError('sync.script', err || 'Script từ chối yêu cầu');
  }
  return r;
}
