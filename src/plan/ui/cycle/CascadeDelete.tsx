import { useState } from 'preact/hooks';
import { t, tryT } from '../../../core/i18n/i18n';
import { countDescendants } from '../../service/cascade';
import { NoticeView, useRun } from '../common';
import { usePlan } from '../plan-context';
import { countsText } from './cycle-util';

/** Xóa hai bước cho mục tiêu / nhiệm vụ: lần một hiện số mục con sẽ xóa kèm, lần hai mới xóa (FR-GOAL-05). */
export function CascadeDelete({
  kind,
  table,
  id,
  remove,
  onDeleted,
}: {
  kind: 'goal' | 'tactic';
  table: 'goals' | 'tactics';
  id: string;
  remove(): Promise<Record<string, number>>;
  onDeleted(counts: Record<string, number>): void;
}) {
  const { ctx } = usePlan();
  const { notice, run, busy } = useRun();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" class="danger" onClick={() => setAsking(true)}>
        {t(`plan.${kind}.delete`)}
      </button>
    );
  }
  const counts = countsText(countDescendants(ctx.store, table, id), tryT);
  return (
    <div role="group" class="confirm" aria-label={t(`plan.${kind}.delete`)}>
      <p>{counts ? t(`plan.${kind}.deleteAsk`, { counts }) : t(`plan.${kind}.deleteAskNone`)}</p>
      <div class="field-row">
        <button
          type="button"
          class="danger"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              onDeleted(await remove());
            })
          }
        >
          {t(`plan.${kind}.confirmDelete`)}
        </button>
        <button type="button" onClick={() => setAsking(false)}>
          {t(`plan.${kind}.cancel`)}
        </button>
      </div>
      <NoticeView notice={notice} />
    </div>
  );
}
