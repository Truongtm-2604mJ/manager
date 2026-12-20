// Google Sheets + Apps Script giả lập để chạy đúng tệp `.gs` đã dựng trong node:vm.
// Mô phỏng các hành vi thật của Sheets từng làm app vấp:
// - setValues ở MỌI ô (kể cả định dạng '@', đã thử trên Sheet thật): chuỗi bắt đầu '=' thành công thức
//   (lưu chữ công thức dạng R1C1, đọc giá trị chỉ thấy kết quả); dấu ' đầu bị bỏ và phần còn lại là chữ thuần;
// - ô không '@' tự đổi chuỗi thành ngày/số (`coerce`);
// - ô lưu UTF-8: nửa cặp thay thế lẻ (emoji bị cắt đôi) thành U+FFFD;
// - Sheet.clear() không xóa danh sách chọn (data validation).
import vm from 'node:vm';
import zlib from 'node:zlib';

export type Val = string | number | boolean | Date;
/** `range`: danh sách lấy từ một vùng ô (dạng `Trang!C2:C`); `list` rỗng khi đó. */
export type Rule = { list: string[]; allowInvalid: boolean; range?: string };
type Grid<T> = (T | undefined)[][];

/** Ô công thức: đọc ra chỉ thấy kết quả, không thấy chữ gốc. */
export const FORMULA_RESULT = '#CÔNG THỨC';
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

export interface SheetState {
  name: string;
  vals: Grid<Val>;
  /** Công thức của ô, dạng R1C1 (theo dòng/cột tương đối nên dời dòng vẫn đúng). */
  forms: Grid<string>;
  fmts: Grid<string>;
  dvs: Grid<Rule>;
  maxR: number;
  maxC: number;
  hidden: boolean;
  /** Cột (đếm từ 1) bị ẩn. */
  hiddenCols: Set<number>;
}

export interface FakeGoogleOptions {
  /** Múi giờ của Sheet; '' = chưa đặt. Mặc định Asia/Ho_Chi_Minh. */
  tz?: string;
  /** Đồng hồ cho `new Date()` trong script. */
  now?: () => number;
}

export const FAKE_URL = 'https://script.google.com/macros/s/FAKE/exec';

type Fn = (...a: unknown[]) => unknown;

/** Bọc đối tượng: phương thức không có trong `impl` (định dạng, màu…) là no-op trả lại chính nó. */
function loose<T extends object>(impl: T): T {
  const p: T = new Proxy(impl, {
    get(t, k) {
      if (k in t) return Reflect.get(t, k);
      if (k === 'then' || typeof k === 'symbol') return undefined;
      return () => p;
    },
  });
  return p;
}

function tzParts(ms: number, tz: string): Record<string, number> {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz || 'UTC',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const out: Record<string, number> = {};
  for (const p of f.formatToParts(new Date(ms))) if (p.type !== 'literal') out[p.type] = +p.value;
  return out;
}

/** Nửa đêm của ngày y-m-d theo múi giờ `tz`. */
export function midnight(y: number, m: number, d: number, tz: string): Date {
  const guess = Date.UTC(y, m - 1, d);
  let t = guess;
  for (let i = 0; i < 2; i++) {
    const p = tzParts(t, tz);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    t = guess - (asUtc - t);
  }
  return new Date(t);
}

const pad2 = (n: number) => String(n).padStart(2, '0');

const colNum = (l: string) => [...l].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const colLetters = (n: number) => {
  let s = '';
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};
/** Công thức A1 → R1C1 tại ô (dòng r, cột c, đếm từ 1). Chỉ tham chiếu ô đơn, đủ cho test. */
export function a1ToR1C1(f: string, r: number, c: number): string {
  return f.replace(
    /(?<![A-Za-z0-9_$])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(])/g,
    (_m, ac: string, l: string, ar: string, n: string) => {
      const row = +n;
      const col = colNum(l);
      const R = ar ? `R${row}` : row === r ? 'R' : `R[${row - r}]`;
      const C = ac ? `C${col}` : col === c ? 'C' : `C[${col - c}]`;
      return R + C;
    },
  );
}
/** Dời các tham chiếu cột A1 từ cột `col` trở đi sang phải một cột. */
function shiftCols(f: string, col: number): string {
  return f.replace(
    /(?<![A-Za-z0-9_$])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(])/g,
    (_m, ac: string, l: string, ar: string, n: string) => {
      const c = colNum(l);
      return `${ac}${colLetters(c >= col ? c + 1 : c)}${ar}${n}`;
    },
  );
}
/** Công thức R1C1 → A1 tại ô (dòng r, cột c). */
export function r1c1ToA1(f: string, r: number, c: number): string {
  return f.replace(
    /(?<![A-Za-z0-9_$])R(\[-?\d+\]|\d+)?C(\[-?\d+\]|\d+)?(?![A-Za-z0-9_(])/g,
    (_m, R?: string, C?: string) => {
      const part = (x: string | undefined, base: number): [number, boolean] =>
        x === undefined
          ? [base, false]
          : x.startsWith('[')
            ? [base + +x.slice(1, -1), false]
            : [+x, true];
      const [row, ar] = part(R, r);
      const [col, ac] = part(C, c);
      return `${ac ? '$' : ''}${colLetters(col)}${ar ? '$' : ''}${row}`;
    },
  );
}

function formatDate(d: Date, tz: string, f: string): string {
  const p = tzParts(d.getTime(), tz);
  if (f === 'HH:mm') return `${pad2(p.hour)}:${pad2(p.minute)}`;
  if (f === 'yyyy-MM-dd') return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
  throw new Error('formatDate: định dạng chưa được giả lập: ' + f);
}

export function makeGoogle(opts: FakeGoogleOptions = {}) {
  const sheets = new Map<string, ReturnType<typeof mkSheet>>();
  const props: Record<string, string> = {};
  const state = { busy: 0, held: false, tz: opts.tz ?? 'Asia/Ho_Chi_Minh', posts: 0 };
  const sleeps: number[] = [];
  const menus: { name: string; items: [string, string][] }[] = [];
  const dialogs: { title: string; html: string }[] = [];
  const prompts: { title: string; text: string }[] = [];
  const alerts: string[] = [];
  /** Câu trả lời xếp sẵn cho `ui.prompt`: chuỗi = bấm OK với chữ đó, null = bấm Hủy. */
  const answers: (string | null)[] = [];
  const now = opts.now ?? (() => Date.now());

  /** Sheets tự đổi kiểu khi ghi giá trị vào ô. */
  function coerce(raw: unknown, fmt: string | undefined): Val | undefined {
    if (raw === '' || raw == null) return undefined;
    if (typeof raw !== 'string') return raw as Val;
    const v = raw.replace(LONE_SURROGATE, '\uFFFD');
    if (v.startsWith("'")) return v.slice(1);
    if (fmt === '@') return v;
    let m: RegExpExecArray | null;
    if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v))) return midnight(+m[1], +m[2], +m[3], state.tz);
    if ((m = /^(\d{4})-(\d{2})$/.exec(v))) return midnight(+m[1], +m[2], 1, state.tz);
    if (/^[-+]?\d+(\.\d+)?$/.test(v)) return Number(v);
    return v;
  }

  function mkSheet(name: string) {
    const s: SheetState = {
      name,
      vals: [],
      forms: [],
      fmts: [],
      dvs: [],
      maxR: 1000,
      maxC: 26,
      hidden: false,
      hiddenCols: new Set(),
    };
    const at = <T>(g: Grid<T>, r: number, c: number) => (g[r] ?? [])[c];
    const put = <T>(g: Grid<T>, r: number, c: number, x: T | undefined) => {
      (g[r] ??= [])[c] = x;
    };
    const filled = (r: (Val | undefined)[] | undefined) =>
      !!r && r.some((c) => c !== undefined && c !== '');
    const lastRow = () => {
      for (let i = s.vals.length - 1; i >= 0; i--) if (filled(s.vals[i])) return i + 1;
      return 0;
    };
    const lastCol = () => {
      let w = 0;
      for (const r of s.vals)
        if (r)
          for (let j = r.length - 1; j >= w; j--) if (r[j] !== undefined && r[j] !== '') w = j + 1;
      return w;
    };
    const sheet = loose({
      _s: s,
      getName: () => name,
      /** Đổi tên tại chỗ: thứ tự trang giữ nguyên; trùng tên thì lỗi, như Sheets. */
      setName(n: string) {
        if (sheets.has(n)) throw new Error('trang đã có ' + n);
        const all = [...sheets.entries()].map(([k, v]) => [k === name ? n : k, v] as const);
        sheets.clear();
        for (const [k, v] of all) sheets.set(k, v);
        name = n;
        return sheet;
      },
      getMaxRows: () => s.maxR,
      getMaxColumns: () => s.maxC,
      insertRowsAfter(_a: number, n: number) {
        s.maxR += n;
        return sheet;
      },
      insertColumnsAfter(_a: number, n: number) {
        s.maxC += n;
        return sheet;
      },
      /** Chèn cột như Sheets: mọi ô (giá trị, công thức, định dạng, danh sách chọn) bên phải dời sang. */
      insertColumnBefore(col: number) {
        // Công thức: tham chiếu tới cột từ `col` trở đi dời sang phải một cột (như Sheets).
        s.forms.forEach((r, i) =>
          r?.forEach((f, j) => {
            if (!f) return;
            const a1 = shiftCols(r1c1ToA1(f, i + 1, j + 1), col);
            r[j] = a1ToR1C1(a1, i + 1, j + 1 >= col ? j + 2 : j + 1);
          }),
        );
        for (const g of [s.vals, s.forms, s.fmts, s.dvs] as Grid<unknown>[])
          for (const r of g) if (r && r.length >= col) r.splice(col - 1, 0, undefined);
        s.maxC += 1;
        s.hiddenCols = new Set([...s.hiddenCols].map((k) => (k >= col ? k + 1 : k)));
        return sheet;
      },
      hideColumns(col: number, n = 1) {
        for (let k = 0; k < n; k++) s.hiddenCols.add(col + k);
        return sheet;
      },
      isColumnHiddenByUser: (col: number) => s.hiddenCols.has(col),
      insertColumnAfter(col: number) {
        return sheet.insertColumnBefore(col + 1);
      },
      /** Xóa dòng như Sheets: cả dòng biến mất, các dòng dưới dồn lên cùng mọi thứ của chúng. */
      deleteRows(row: number, n: number) {
        for (const g of [s.vals, s.forms, s.fmts, s.dvs] as Grid<unknown>[]) g.splice(row - 1, n);
        s.maxR -= n;
        return sheet;
      },
      deleteRow(row: number) {
        return sheet.deleteRows(row, 1);
      },
      clear() {
        s.vals = [];
        s.forms = [];
        s.fmts = []; // giữ nguyên danh sách chọn, đúng như Sheets thật
        return sheet;
      },
      hideSheet() {
        s.hidden = true;
        return sheet;
      },
      isSheetHidden: () => s.hidden,
      getIndex: () => [...sheets.keys()].indexOf(name) + 1,
      getLastRow: lastRow,
      getLastColumn: lastCol,
      getDataRange: () => range(1, 1, Math.max(lastRow(), 1), Math.max(lastCol(), 1)),
      getRange(r: number | string, c?: number, nr = 1, nc = 1) {
        if (typeof r !== 'string') return range(r, c as number, nr, nc);
        // A1 một cột, ví dụ "C2:C" (hết cột) hoặc "C2:C9".
        const m = /^([A-Z]+)(\d+):([A-Z]+)(\d*)$/.exec(r);
        if (!m || m[1] !== m[3]) throw new Error('A1 chưa được giả lập: ' + r);
        const last = m[4] ? +m[4] : s.maxR;
        return range(+m[2], colNum(m[1]), last - +m[2] + 1, 1, r);
      },
    });
    /** Ghi một ô như Sheets thật: chuỗi '=…' thành công thức ở mọi định dạng, kể cả '@'. */
    function write(i: number, j: number, x: unknown) {
      const fmt = at(s.fmts, i, j);
      if (typeof x === 'string' && x.startsWith('=')) {
        setF(i, j, a1ToR1C1(x, i + 1, j + 1));
        return;
      }
      put(s.forms, i, j, undefined);
      put(s.vals, i, j, coerce(x, fmt));
    }
    function setF(i: number, j: number, f: string) {
      if (!f) {
        put(s.forms, i, j, undefined);
        put(s.vals, i, j, undefined);
        return;
      }
      put(s.forms, i, j, f);
      put(s.vals, i, j, FORMULA_RESULT);
    }
    function range(r: number, c: number, nr: number, nc: number, a1?: string) {
      if (r < 1 || c < 1 || nr < 1 || nc < 1) throw new Error(`ô không hợp lệ ${name} ${r},${c}`);
      if (r + nr - 1 > s.maxR || c + nc - 1 > s.maxC) throw new Error(`ngoài trang ${name}`);
      const each = (fn: (i: number, j: number) => void) => {
        for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) fn(r - 1 + i, c - 1 + j);
      };
      const grid = <T>(fn: (i: number, j: number) => T): T[][] => {
        const out: T[][] = [];
        for (let i = 0; i < nr; i++) {
          const row: T[] = [];
          for (let j = 0; j < nc; j++) row.push(fn(r - 1 + i, c - 1 + j));
          out.push(row);
        }
        return out;
      };
      const fit = (v: unknown[][]) => {
        if (v.length !== nr || v.some((x) => x.length !== nc))
          throw new Error('kích thước ô không khớp ' + name);
      };
      const rg = loose({
        getSheet: () => sheet,
        getA1Notation: () => a1 ?? `${colLetters(c)}${r}:${colLetters(c + nc - 1)}${r + nr - 1}`,
        getRow: () => r,
        getColumn: () => c,
        getNumRows: () => nr,
        getNumColumns: () => nc,
        setValues(v: unknown[][]) {
          fit(v);
          each((i, j) => write(i, j, v[i - r + 1][j - c + 1]));
          return rg;
        },
        setValue(x: unknown) {
          write(r - 1, c - 1, x);
          return rg;
        },
        getFormulas: () =>
          grid((i, j) => {
            const f = at(s.forms, i, j);
            return f ? r1c1ToA1(f, i + 1, j + 1) : '';
          }),
        getFormulasR1C1: () => grid((i, j) => at(s.forms, i, j) ?? ''),
        getNumberFormats: () => grid((i, j) => at(s.fmts, i, j) ?? 'General'),
        setFormula(f: string) {
          setF(r - 1, c - 1, a1ToR1C1(f, r, c));
          return rg;
        },
        setFormulas(f: string[][]) {
          fit(f);
          each((i, j) => setF(i, j, a1ToR1C1(f[i - r + 1][j - c + 1], i + 1, j + 1)));
          return rg;
        },
        setFormulasR1C1(f: string[][]) {
          fit(f);
          each((i, j) => setF(i, j, f[i - r + 1][j - c + 1]));
          return rg;
        },
        getValues() {
          const out: Val[][] = [];
          for (let i = 0; i < nr; i++) {
            const row: Val[] = [];
            for (let j = 0; j < nc; j++) row.push(at(s.vals, r - 1 + i, c - 1 + j) ?? '');
            out.push(row);
          }
          return out;
        },
        getValue: () => at(s.vals, r - 1, c - 1) ?? '',
        clearContent() {
          each((i, j) => {
            put(s.vals, i, j, undefined);
            put(s.forms, i, j, undefined);
          });
          return rg;
        },
        setNumberFormat(f: string) {
          each((i, j) => put(s.fmts, i, j, f));
          return rg;
        },
        setNumberFormats(f: string[][]) {
          fit(f);
          each((i, j) => put(s.fmts, i, j, f[i - r + 1][j - c + 1]));
          return rg;
        },
        setDataValidation(rule: Rule | null) {
          each((i, j) => put(s.dvs, i, j, rule ?? undefined));
          return rg;
        },
        clearDataValidations() {
          each((i, j) => put(s.dvs, i, j, undefined));
          return rg;
        },
      });
      return rg;
    }
    return sheet;
  }

  const ss = loose({
    getSheetByName: (n: string) => sheets.get(n) ?? null,
    insertSheet: (n: string) => {
      if (sheets.has(n)) throw new Error('trang đã có ' + n);
      const s = mkSheet(n);
      sheets.set(n, s);
      return s;
    },
    getSheets: () => [...sheets.values()],
    getSpreadsheetTimeZone: () => state.tz,
    setSpreadsheetTimeZone: (z: string) => {
      state.tz = z;
    },
  });

  const bytes = (b: unknown) =>
    typeof b === 'string' ? Buffer.from(b, 'utf8') : Buffer.from(b as Uint8Array);
  const blob = (b: Buffer) => ({ bytes: b, getDataAsString: () => b.toString('utf8') });

  class FakeDate extends Date {
    constructor(...a: unknown[]) {
      if (a.length === 0) super(now());
      else super(...(a as [string]));
    }
    static now() {
      return now();
    }
  }

  const quiet = new Proxy({}, { get: () => () => undefined });
  const context: Record<string, unknown> = {
    SpreadsheetApp: loose({
      getActiveSpreadsheet: () => ss,
      flush() {},
      newDataValidation: () => {
        const rule: Rule = { list: [], allowInvalid: true };
        const b = loose({
          requireValueInList(l: string[]) {
            rule.list = [...l];
            return b;
          },
          requireValueInRange(rg: { getSheet(): { getName(): string }; getA1Notation(): string }) {
            rule.range = `${rg.getSheet().getName()}!${rg.getA1Notation()}`;
            return b;
          },
          setAllowInvalid(x: boolean) {
            rule.allowInvalid = x;
            return b;
          },
          build: () => rule,
        });
        return b;
      },
      getUi: () => ({
        ButtonSet: { OK_CANCEL: 'OK_CANCEL' },
        Button: { OK: 'OK', CANCEL: 'CANCEL' },
        prompt(title: string, text: string) {
          prompts.push({ title, text });
          const a = answers.length ? answers.shift()! : null;
          return {
            getSelectedButton: () => (a === null ? 'CANCEL' : 'OK'),
            getResponseText: () => a ?? '',
          };
        },
        alert(msg: string) {
          alerts.push(msg);
        },
        createMenu(name: string) {
          const m = { name, items: [] as [string, string][] };
          const b = {
            addItem(label: string, fn: string) {
              m.items.push([label, fn]);
              return b;
            },
            addSeparator: () => b,
            addToUi() {
              menus.push(m);
            },
          };
          return b;
        },
        showModalDialog(html: { getContent(): string }, title: string) {
          dialogs.push({ title, html: html.getContent() });
        },
      }),
    }),
    HtmlService: {
      createHtmlOutput(s: string) {
        const o = loose({ getContent: () => s });
        return o;
      },
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => {
          if (state.busy > 0) {
            state.busy--;
            return false;
          }
          if (state.held) return false;
          state.held = true;
          return true;
        },
        releaseLock() {
          state.held = false;
        },
      }),
    },
    ContentService: {
      createTextOutput: (s: string) => {
        const o = { getContent: () => s, setMimeType: () => o };
        return o;
      },
      MimeType: { JSON: 'JSON' },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => (k in props ? props[k] : null),
        setProperty: (k: string, v: string) => {
          props[k] = String(v);
        },
        deleteProperty: (k: string) => {
          delete props[k];
        },
      }),
    },
    Session: { getScriptTimeZone: () => 'Asia/Ho_Chi_Minh' },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      sleep(ms: number) {
        sleeps.push(ms); // đồng hồ giả: không chờ thật
      },
      formatDate,
      parseDate(s: string, tz: string, f: string) {
        const m = f === 'yyyy-MM-dd' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
        if (!m) throw new Error('parseDate: định dạng chưa được giả lập: ' + f);
        return midnight(+m[1], +m[2], +m[3], tz);
      },
      base64Decode: (s: string) => Buffer.from(s, 'base64'),
      newBlob: (b: unknown) => blob(bytes(b)),
      ungzip: (b: { bytes: Buffer }) => blob(zlib.gunzipSync(b.bytes)),
    },
    Logger: { log() {} },
    console: quiet,
    Date: FakeDate,
    Math,
    JSON,
    Array,
    Object,
    String,
    Number,
  };
  vm.createContext(context);

  const fn = (name: string): Fn => {
    const f = context[name];
    if (typeof f !== 'function') throw new Error('script chưa có hàm ' + name);
    return f as Fn;
  };
  const raw = (n: string): SheetState => {
    const x = sheets.get(n);
    if (!x) throw new Error('không có trang ' + n);
    return x._s;
  };
  const colOf = (n: string, c: string | number): number => {
    if (typeof c === 'number') return c;
    const i = (raw(n).vals[0] ?? []).indexOf(c);
    if (i < 0) throw new Error(`trang ${n} không có cột ${c}`);
    return i + 1;
  };

  const G = {
    context,
    sheets,
    props,
    state,
    sleeps,
    menus,
    dialogs,
    prompts,
    alerts,
    answers,
    /** Chạy mã (tệp .gs) trong môi trường Apps Script giả. */
    run(code: string): void {
      vm.runInContext(code, context);
    },
    /** Tính một biểu thức trong môi trường script (đọc hằng như SPEC). */
    evaluate(code: string): unknown {
      return vm.runInContext(code, context);
    },
    /** Gọi hàm toàn cục của script. */
    call(name: string, ...args: unknown[]): unknown {
      return fn(name)(...args);
    },
    /** Khóa kết nối (tạo nếu chưa có). URL do người dùng nhập qua `ui.prompt`, xem `answers`. */
    conn(): { url: string; key: string } {
      return { url: FAKE_URL, key: String(fn('getKey_')(true)) };
    },
    /** Gửi POST như Web App (body: chuỗi thô hoặc object). */
    async post(body: string | object): Promise<Record<string, unknown>> {
      state.posts++;
      const contents = typeof body === 'string' ? body : JSON.stringify(body);
      const out = fn('doPost')({ postData: { contents } }) as { getContent(): string };
      return JSON.parse(out.getContent()) as Record<string, unknown>;
    },
    async get(): Promise<Record<string, unknown>> {
      const out = fn('doGet')() as { getContent(): string };
      return JSON.parse(out.getContent()) as Record<string, unknown>;
    },
    /** Giải gói app gửi (kể cả gói nén). */
    decode(body: string): Record<string, unknown> {
      const b = JSON.parse(body) as Record<string, unknown>;
      if (typeof b.gz !== 'string') return b;
      const inner = JSON.parse(zlib.gunzipSync(Buffer.from(b.gz, 'base64')).toString('utf8'));
      return { ...(inner as Record<string, unknown>), key: b.key };
    },
    sh: (n: string) => sheets.get(n),
    raw,
    headers: (n: string): string[] => Array.from(raw(n).vals[0] ?? [], (h) => String(h ?? '')),
    /** Các dòng dữ liệu (bỏ dòng trống), giá trị ô thô. */
    rows(n: string): Val[][] {
      const w = G.headers(n).length;
      return raw(n)
        .vals.slice(1)
        .filter((r) => r && r.some((c) => c !== undefined && c !== ''))
        .map((r) => Array.from({ length: w }, (_, j) => r[j] ?? ''));
    },
    /** Dòng trên trang (1 = tiêu đề) có cột `h` = `v`; không có → -1. */
    find(n: string, h: string, v: unknown): number {
      const j = colOf(n, h) - 1;
      const i = raw(n).vals.findIndex((r, k) => k > 0 && r && String(r[j] ?? '') === String(v));
      return i < 0 ? -1 : i + 1;
    },
    value(n: string, row: number, c: string | number): Val | '' {
      return (raw(n).vals[row - 1] ?? [])[colOf(n, c) - 1] ?? '';
    },
    /** Công thức A1 của ô ('' nếu không có). */
    formula(n: string, row: number, c: string | number): string {
      const col = colOf(n, c);
      const f = (raw(n).forms[row - 1] ?? [])[col - 1];
      return f ? r1c1ToA1(f, row, col) : '';
    },
    format(n: string, row: number, c: string | number): string {
      return (raw(n).fmts[row - 1] ?? [])[colOf(n, c) - 1] ?? '';
    },
    validation(n: string, row: number, c: string | number): string[] | null {
      const d = (raw(n).dvs[row - 1] ?? [])[colOf(n, c) - 1];
      return d ? [...d.list] : null;
    },
    /** Quy tắc nhập liệu đầy đủ của ô (kể cả nguồn là vùng ô); không có → null. */
    validationRule(n: string, row: number, c: string | number): Rule | null {
      const d = (raw(n).dvs[row - 1] ?? [])[colOf(n, c) - 1];
      return d ? { ...d, list: [...d.list] } : null;
    },
    /** Cột đang ẩn trên trang (theo tiêu đề). */
    isHidden(n: string, c: string): boolean {
      return raw(n).hiddenCols.has(colOf(n, c));
    },
    /** Sửa tay một ô (Sheets tự đổi kiểu theo định dạng ô) rồi chạy onEdit như Sheets thật. */
    edit(n: string, row: number, c: string | number, value: Val): void {
      const sh = sheets.get(n);
      if (!sh) throw new Error('không có trang ' + n);
      const rg = sh.getRange(row, colOf(n, c));
      rg.setValue(value);
      if (typeof context.onEdit === 'function') (context.onEdit as Fn)({ range: rg, value });
    },
    /** Gõ tay một dòng mới ngay dưới dòng cuối (mỗi ô một lần sửa). */
    addRow(n: string, obj: Record<string, Val>): number {
      const at = sheets.get(n)!.getLastRow() + 1;
      for (const [h, v] of Object.entries(obj)) G.edit(n, at, h, v);
      return at;
    },
    /** Xóa tay cả dòng (các dòng dưới dồn lên). */
    deleteRow(n: string, row: number): void {
      const s = raw(n);
      for (const g of [s.vals, s.forms, s.fmts, s.dvs] as Grid<unknown>[]) g.splice(row - 1, 1);
    },
    /** Kéo sắp xếp lại các dòng dữ liệu (đảo ngược thứ tự). */
    reverseRows(n: string): void {
      const s = raw(n);
      const last = sheets.get(n)!.getLastRow();
      for (const g of [s.vals, s.forms, s.fmts, s.dvs] as Grid<unknown>[]) {
        const body = g.slice(1, last).reverse();
        g.splice(1, body.length, ...body);
      }
    },
    /** Người dùng xóa định dạng cả trang (ví dụ dán từ nơi khác). */
    clearFormats(n: string): void {
      raw(n).fmts = [];
    },
  };
  return G;
}

export type FakeGoogle = ReturnType<typeof makeGoogle>;
