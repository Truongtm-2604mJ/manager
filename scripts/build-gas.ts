// Dựng tệp Apps Script `.gs` từ mô tả bảng: `const SPEC = …;` + `gas/core.js` + `gas/<module>.js`.
// Chạy: `npm run build:gas` → `dist-gas/Plan.gs` (dán vào Apps Script của Sheet).
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { headersOf } from '../src/core/sheet/cells';
import { nameFieldOf } from '../src/core/sheet/table';
import type { ColType, TableDef } from '../src/core/sheet/types';
import { TECH } from '../src/core/sheet/types';
// Nguồn bảng của bản dựng: một dòng import duy nhất. Trang Hướng dẫn do app gửi khi đồng bộ, không nhúng vào script.
import { FINANCE_TABLES } from '../src/finance/sheet/tables';
import { PLAN_TABLES as GAS_TABLES } from '../src/plan/sheet/tables';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RESERVED = ['_Sao lưu', 'Hướng dẫn'];

export type GasModule = 'plan' | 'finance';

export interface GasSpec {
  module: GasModule;
  version: string;
  tech: typeof TECH;
  /** Các trang sửa được, thứ tự cha → con (cũng là thứ tự trang). */
  sheets: {
    name: string;
    /** Tên cũ của trang: script đổi tên trang tại chỗ. */
    aka?: string[];
    key: string;
    headers: string[];
    /** `optional`: cột được phép thiếu trên trang (như `readSheetTable`): thiếu cột khác mà có dữ liệu → không ghi đè. */
    cols: {
      header: string;
      type: ColType;
      list?: string[];
      optional?: boolean;
      /** Tiêu đề cũ của cột: script đổi chữ ô tiêu đề sang `header` tại chỗ. */
      aka?: string[];
      /** Cột chọn cha theo tên: danh sách thả xuống lấy từ cột tên của trang cha. */
      source?: { sheet: string; header: string };
    }[];
  }[];
}

export function gasSpec(module: GasModule, tables: TableDef[], version: string): GasSpec {
  const seen = new Set<string>();
  for (const t of tables) {
    if (RESERVED.includes(t.sheet)) throw new Error(`Tên trang "${t.sheet}" đã dành riêng`);
    if (seen.has(t.sheet)) throw new Error(`Tên trang "${t.sheet}" bị trùng`);
    seen.add(t.sheet);
    const hs = headersOf(t);
    if (new Set(hs).size !== hs.length) throw new Error(`Trang "${t.sheet}" có tiêu đề cột trùng`);
  }
  const text = (header: string, optional?: boolean) =>
    optional ? { header, type: 'text' as ColType, optional } : { header, type: 'text' as ColType };
  return {
    module,
    version,
    tech: TECH,
    sheets: tables.map((t) => ({
      name: t.sheet,
      ...(t.aka?.length ? { aka: t.aka } : {}),
      key: t.key,
      headers: headersOf(t),
      cols: [
        text(TECH.id),
        ...t.cols.map((c) => {
          const list =
            c.type === 'enum' && c.values?.length
              ? c.values.map((v) => v.label)
              : c.type === 'bool'
                ? ['Có']
                : undefined;
          const parent =
            c.ref?.by === 'name' ? tables.find((p) => p.key === c.ref!.table) : undefined;
          const nameCol = parent?.cols.find((x) => x.field === nameFieldOf(parent) && !x.ref);
          return {
            header: c.header,
            type: c.type,
            ...(list ? { list } : {}),
            ...(parent && nameCol && !c.virtual
              ? { source: { sheet: parent.sheet, header: nameCol.header } }
              : {}),
            ...(c.optional ? { optional: true } : {}),
            ...(c.aka?.length ? { aka: c.aka } : {}),
          };
        }),
        text(TECH.del, true),
        text(TECH.stamp, true),
        text(TECH.note, true),
      ],
    })),
  };
}

function source(module: GasModule): { core: string; mod: string } {
  return {
    core: readFileSync(resolve(ROOT, 'gas/core.js'), 'utf8'),
    mod: readFileSync(resolve(ROOT, `gas/${module}.js`), 'utf8'),
  };
}

export function buildGas(opts: { module: GasModule; tables: TableDef[]; version: string }): string {
  const spec = gasSpec(opts.module, opts.tables, opts.version);
  const { core, mod } = source(opts.module);
  return [
    `// Manager v2: ${opts.module}.gs, bản dựng tự động bằng \`npm run build:gas\`. Đừng sửa tay.`,
    `const SPEC = ${JSON.stringify(spec, null, 2)};`,
    '',
    core,
    mod,
  ].join('\n');
}

/** Phiên bản = phiên bản app + dấu vân tay nội dung: đổi script hoặc bảng thì app gửi đủ lại một lần. */
export function gasVersion(module: GasModule, tables: TableDef[]): string {
  const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')) as {
    version: string;
  };
  const body = buildGas({ module, tables, version: '' });
  return `${pkg.version}-${createHash('sha256').update(body).digest('hex').slice(0, 8)}`;
}

/** Bản dựng đủ phiên bản cho một bộ bảng (test lõi dùng bảng mẫu). */
export function gasFor(module: GasModule, tables: TableDef[]): string {
  return buildGas({ module, tables, version: gasVersion(module, tables) });
}

/** Đúng nội dung `dist-gas/Plan.gs`. */
export function planGas(): string {
  return gasFor('plan', GAS_TABLES);
}

export const PLAN_GAS_TABLES = GAS_TABLES;

/** Đúng nội dung `dist-gas/Finance.gs`. */
export function financeGas(): string {
  return gasFor('finance', FINANCE_TABLES);
}

function main(): void {
  for (const [file, build] of [
    ['Plan.gs', planGas],
    ['Finance.gs', financeGas],
  ] as const) {
    const out = resolve(ROOT, 'dist-gas', file);
    mkdirSync(dirname(out), { recursive: true });
    const code = build();
    writeFileSync(out, code);
    console.log(`Đã dựng ${out} (${code.length} ký tự).`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
