import { useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Area } from '../../model/types';
import { saveArea, type GoalTreeNode } from '../../service/life';
import type { ProgressIndex } from '../../service/progress';
import { IconButton, NoticeView, useRun } from '../common';
import { usePlan } from '../plan-context';
import { PlanTree } from './GoalTree';
import { LongGoalForm } from './LongGoalScreen';
import { navigate } from '../../../core/ui/router';

/**
 * Mong muốn của mặt: lưu khi rời ô, và chỉ gửi mong muốn (không gửi tên) để không ghi đè tên vừa đến từ đồng bộ.
 * Chưa gõ thì ô theo kho; gõ rồi mà không đổi gì so với kho thì không ghi.
 */
function Vision({ area }: { area: Area }) {
  const { ctx } = usePlan();
  const { notice, run } = useRun();
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (): void => {
    if (draft === null) return;
    if (draft === area.vision) {
      setDraft(null);
      return;
    }
    void run(async () => {
      await saveArea(ctx, { id: area.id, vision: draft });
      setDraft(null);
    });
  };
  return (
    <>
      <div class="field area-vision">
        <textarea
          rows={1}
          aria-label={t('plan.life.visionOf', { name: area.name })}
          placeholder={t('plan.life.noVision')}
          value={draft ?? area.vision}
          onInput={(e) => setDraft((e.target as HTMLTextAreaElement).value)}
          onBlur={commit}
        />
      </div>
      <NoticeView notice={notice} />
    </>
  );
}

/** Thẻ một mặt: tên, ＋ thêm kế hoạch, mong muốn và cây kế hoạch; mặt chưa có kế hoạch không có khối danh sách. */
export function AreaCard({
  area,
  nodes,
  prog,
}: {
  area: Area;
  nodes: GoalTreeNode[];
  prog: ProgressIndex;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <section class="card area-card" aria-label={area.name}>
      <div class="screen-head">
        <h2>{area.name}</h2>
        {adding ? null : (
          <IconButton
            icon="＋"
            label={t('plan.life.addToArea', { name: area.name })}
            tone="add"
            onClick={() => setAdding(true)}
          />
        )}
      </div>
      <Vision area={area} />
      {adding ? (
        <LongGoalForm
          areaId={area.id}
          onSaved={(lg) => {
            setAdding(false);
            navigate(`/plan/longgoal/${lg.id}`);
          }}
          onCancel={() => setAdding(false)}
        />
      ) : null}
      {nodes.length > 0 ? <PlanTree nodes={nodes} prog={prog} /> : null}
    </section>
  );
}
