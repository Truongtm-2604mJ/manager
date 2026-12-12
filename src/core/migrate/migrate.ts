import { AppError } from '../errors';
import type { Snapshot } from '../storage/types';

export type Migration = { to: number; up: (s: Snapshot) => Snapshot };

/** Applies, in ascending `to` order, every step with `s.schemaVersion < to <= target`. Pure. */
export function migrate(s: Snapshot, migrations: Migration[], target: number): Snapshot {
  if (s.schemaVersion > target) {
    throw new AppError('migrate.too_new', `schemaVersion ${s.schemaVersion} > ${target}`);
  }
  const seen = new Set<number>();
  for (const m of migrations) {
    if (seen.has(m.to)) throw new AppError('migrate.duplicate', `duplicate step to ${m.to}`);
    seen.add(m.to);
  }
  let cur: Snapshot = structuredClone(s);
  const steps = migrations
    .filter((m) => m.to > s.schemaVersion && m.to <= target)
    .sort((a, b) => a.to - b.to);
  for (const m of steps) {
    // Each step must lead on from the version reached so far, so a missing link is a gap.
    if (m.to !== cur.schemaVersion + 1)
      throw new AppError('migrate.gap', `no step to ${cur.schemaVersion + 1}`);
    cur = { ...m.up(cur), schemaVersion: m.to };
  }
  if (cur.schemaVersion !== target)
    throw new AppError('migrate.gap', `no step to ${cur.schemaVersion + 1}`);
  return cur;
}
