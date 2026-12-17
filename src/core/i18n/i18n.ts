import { signal } from '@preact/signals';
import { en } from './en';
import { vi, type Messages } from './vi';

export type Lang = 'vi' | 'en';

type Paths<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Paths<T[K], `${P}${K}.`>;
}[keyof T & string];

export type MessageKey = Paths<typeof vi>;

const STORAGE_KEY = 'manager.lang';
const catalogs: Record<Lang, Messages> = { vi, en };

export function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === 'en' ? 'en' : 'vi';
  } catch {
    return 'vi';
  }
}

function applyHtmlLang(l: Lang): void {
  if (typeof document !== 'undefined') document.documentElement.lang = l;
}

export const lang = signal<Lang>(initialLang());
applyHtmlLang(lang.value);

export function setLang(l: Lang): void {
  lang.value = l;
  applyHtmlLang(l);
  try {
    localStorage.setItem(STORAGE_KEY, l);
  } catch {
    // storage may be blocked; the choice still applies for this session
  }
}

export function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (m, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : m,
  );
}

function lookup(tree: Messages, key: string): string {
  let node: unknown = tree;
  for (const part of key.split('.')) node = (node as Record<string, unknown>)[part];
  return node as string;
}

/** Tra khóa động (ví dụ mã lỗi); không có thì `undefined`. */
export function tryT(key: string, params?: Record<string, string | number>): string | undefined {
  let node: unknown = catalogs[lang.value];
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? interpolate(node, params) : undefined;
}

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  return interpolate(lookup(catalogs[lang.value], key), params);
}
