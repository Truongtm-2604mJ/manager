import { AppError } from '../errors';

function defaultRand(bytes: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(bytes));
}

export function newId(prefix: string, rand: (bytes: number) => Uint8Array = defaultRand): string {
  if (!/^[a-z]{1,4}$/.test(prefix)) throw new AppError('id.bad_prefix');
  const hex = Array.from(rand(6), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}
