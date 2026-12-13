import { gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../src/core/errors';
import { callScript, parseConnection, type FetchFn } from '../../../src/core/sync/transport';

const URL_ = 'https://script.google.com/macros/s/ABCDEF/exec';
const KEY = 'k'.repeat(32);
const conn = { url: URL_, key: KEY };

type Sent = { url: string; body: string; headers: Record<string, string>; signal: AbortSignal };

function fakeFetch(reply: (sent: Sent) => { ok?: boolean; status?: number; text: string }) {
  const calls: Sent[] = [];
  const fetch: FetchFn = async (url, init) => {
    const sent = { url, body: init.body, headers: init.headers, signal: init.signal };
    calls.push(sent);
    const r = reply(sent);
    return { ok: r.ok ?? true, status: r.status ?? 200, text: async () => r.text };
  };
  return { fetch, calls };
}

const okJson =
  (o: object = {}) =>
  () => ({ text: JSON.stringify({ ok: true, ...o }) });

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    return (e as AppError).code;
  }
  throw new Error('expected rejection');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('parseConnection', () => {
  it('đọc mã kết nối hợp lệ', () => {
    expect(parseConnection(`  ${URL_}#${KEY} `)).toEqual({ url: URL_, key: KEY });
  });
  it.each([
    '',
    `${URL_}`,
    `${URL_}#short`,
    `http://script.google.com/macros/s/A/exec#${KEY}`,
    `https://example.com/macros/s/A/exec#${KEY}`,
    `https://script.google.com/macros/s/A/dev#${KEY}`,
    `${URL_}#${KEY}!`,
  ])('từ chối mã sai: %s', (code) => {
    expect(parseConnection(code)).toBeNull();
  });
});

describe('callScript', () => {
  it('NFR-SEC-02 gói có khóa, POST chữ thuần không preflight', async () => {
    const f = fakeFetch(okJson({ pong: 1 }));
    const j = await callScript(conn, { action: 'ping' }, { fetch: f.fetch });
    expect(j).toEqual({ ok: true, pong: 1 });
    expect(f.calls[0].url).toBe(URL_);
    expect(f.calls[0].headers).toEqual({ 'Content-Type': 'text/plain;charset=utf-8' });
    expect(JSON.parse(f.calls[0].body)).toEqual({ key: KEY, action: 'ping' });
  });

  it('gói lớn hơn 2 KB được nén gzip thành { key, gz }', async () => {
    const f = fakeFetch(okJson());
    const body = { action: 'snapshot', blob: 'xyz'.repeat(2000) };
    await callScript(conn, body, { fetch: f.fetch });
    const sent = JSON.parse(f.calls[0].body) as { key: string; gz: string };
    expect(Object.keys(sent).sort()).toEqual(['gz', 'key']);
    expect(sent.key).toBe(KEY);
    const json = gunzipSync(Buffer.from(sent.gz, 'base64')).toString('utf8');
    expect(JSON.parse(json)).toEqual(body);
  });

  it('gói nhỏ không nén', async () => {
    const f = fakeFetch(okJson());
    await callScript(conn, { action: 'pull', names: ['A'] }, { fetch: f.fetch });
    expect(JSON.parse(f.calls[0].body)).toEqual({ key: KEY, action: 'pull', names: ['A'] });
  });

  it('gzip: false thì gửi thẳng dù lớn', async () => {
    const f = fakeFetch(okJson());
    const body = { action: 'snapshot', blob: 'xyz'.repeat(2000) };
    await callScript(conn, body, { fetch: f.fetch, gzip: false });
    expect(JSON.parse(f.calls[0].body)).toEqual({ key: KEY, ...body });
  });

  it('không có CompressionStream thì gửi thẳng', async () => {
    vi.stubGlobal('CompressionStream', undefined);
    const f = fakeFetch(okJson());
    const body = { action: 'snapshot', blob: 'xyz'.repeat(2000) };
    await callScript(conn, body, { fetch: f.fetch });
    expect(JSON.parse(f.calls[0].body)).toEqual({ key: KEY, ...body });
  });

  it('fetch ném lỗi → sync.network', async () => {
    const fetch: FetchFn = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await codeOf(callScript(conn, { action: 'ping' }, { fetch }))).toBe('sync.network');
  });

  it('HTTP lỗi → sync.network; 401/403 → sync.auth', async () => {
    const e500 = fakeFetch(() => ({ ok: false, status: 500, text: 'oops' }));
    expect(await codeOf(callScript(conn, { action: 'ping' }, { fetch: e500.fetch }))).toBe(
      'sync.network',
    );
    const e403 = fakeFetch(() => ({ ok: false, status: 403, text: 'no' }));
    expect(await codeOf(callScript(conn, { action: 'ping' }, { fetch: e403.fetch }))).toBe(
      'sync.auth',
    );
  });

  it('nội dung không phải JSON → sync.script', async () => {
    const f = fakeFetch(() => ({ text: '<html>Sign in</html>' }));
    expect(await codeOf(callScript(conn, { action: 'ping' }, { fetch: f.fetch }))).toBe(
      'sync.script',
    );
  });

  it.each([
    ['auth', 'sync.auth'],
    ['busy', 'sync.busy'],
    ['conflict', 'sync.conflict'],
    ['need_backup', 'sync.need_backup'],
  ])('script trả error %s → %s', async (error, code) => {
    const f = fakeFetch(() => ({ text: JSON.stringify({ ok: false, error }) }));
    expect(await codeOf(callScript(conn, { action: 'ping' }, { fetch: f.fetch }))).toBe(code);
  });

  it('lỗi khác của script → sync.script kèm thông điệp của script', async () => {
    const f = fakeFetch(() => ({ text: JSON.stringify({ ok: false, error: 'Sheet hỏng' }) }));
    try {
      await callScript(conn, { action: 'ping' }, { fetch: f.fetch });
      throw new Error('expected rejection');
    } catch (e) {
      expect((e as AppError).code).toBe('sync.script');
      expect((e as AppError).message).toBe('Sheet hỏng');
    }
  });

  it('hết giờ chờ → sync.timeout, yêu cầu bị hủy', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const fetch: FetchFn = (_url, init) => {
      signal = init.signal;
      return new Promise(() => undefined);
    };
    const p = codeOf(callScript(conn, { action: 'ping' }, { fetch, timeoutMs: 5000 }));
    await vi.advanceTimersByTimeAsync(4999);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await p).toBe('sync.timeout');
    expect(signal?.aborted).toBe(true);
  });

  it('mặc định chờ 100 giây, tính cả lúc đọc nội dung', async () => {
    vi.useFakeTimers();
    const fetch: FetchFn = async () => ({
      ok: true,
      status: 200,
      text: () => new Promise<string>(() => undefined),
    });
    const p = codeOf(callScript(conn, { action: 'ping' }, { fetch }));
    await vi.advanceTimersByTimeAsync(99_999);
    let done = false;
    void p.then(() => (done = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await p).toBe('sync.timeout');
  });

  it('fetch bị hủy do AbortError trước hạn giờ thì vẫn là sync.network', async () => {
    const fetch: FetchFn = async () => {
      throw new DOMException('aborted', 'AbortError');
    };
    expect(await codeOf(callScript(conn, { action: 'ping' }, { fetch }))).toBe('sync.network');
  });

  it('hết giờ mà fetch từ chối ngay bằng AbortError khi bị hủy → vẫn là sync.timeout', async () => {
    vi.useFakeTimers();
    const fetch: FetchFn = (_url, init) =>
      new Promise((_, reject) => {
        init.signal.addEventListener('abort', () =>
          reject(new DOMException('The operation was aborted.', 'AbortError')),
        );
      });
    const p = codeOf(callScript(conn, { action: 'ping' }, { fetch, timeoutMs: 1000 }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(await p).toBe('sync.timeout');
  });
});
