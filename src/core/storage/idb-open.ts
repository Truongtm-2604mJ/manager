import { AppError } from '../errors';

/**
 * Opens an IndexedDB database.
 *
 * - `versionchange` from another connection closes this one so that others can upgrade.
 * - If our own upgrade is blocked by a connection that does not close, the promise rejects with
 *   `AppError('storage.blocked')` instead of hanging; a connection that opens late is closed.
 */
export function openIdb(
  factory: IDBFactory,
  name: string,
  version: number | undefined,
  onUpgrade: (db: IDBDatabase) => void,
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = factory.open(name, version);
    let settled = false;
    req.onupgradeneeded = () => onUpgrade(req.result);
    req.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new AppError('storage.blocked', name));
    };
    req.onerror = () => {
      if (settled) return;
      settled = true;
      reject(req.error ?? new AppError('storage.open_failed', name));
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      if (settled) {
        db.close();
        return;
      }
      settled = true;
      resolve(db);
    };
  });
}
