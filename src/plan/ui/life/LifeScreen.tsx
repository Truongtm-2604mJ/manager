import { useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import { navigate } from '../../../core/ui/router';
import type { Group, Vision } from '../../model/types';
import { settings } from '../../service/context';
import { setVision } from '../../service/life';
import { GROUPS } from '../../service/score';
import { IconButton, NoticeView, useRun } from '../common';
import { usePlan } from '../plan-context';
import { Areas } from './Areas';
import { GoalTree } from './GoalTree';
import { LongGoalForm } from './LongGoalScreen';
import { Milestones } from './Milestones';

function VisionField({ group, name }: { group: Group; name: string }) {
  const { ctx } = usePlan();
  const { notice, run } = useRun();
  const saved = ctx.store.all<Vision>('visions').find((v) => v.group === group)?.text ?? '';
  // Chỉ giữ bản sửa chưa lưu; không có thì hiện đúng giá trị đang lưu (tự làm mới khi đồng bộ).
  const [edit, setEdit] = useState<string | null>(null);
  const text = edit ?? saved;
  const save = (): void => {
    if (edit === null || edit === saved) return;
    void run(async () => {
      await setVision(ctx, group, edit);
      setEdit(null);
      return t('plan.life.visionSaved');
    });
  };
  return (
    <div>
      <label class="field">
        {t('plan.life.visionOf', { name })}
        <textarea
          value={text}
          onInput={(e) => setEdit((e.target as HTMLTextAreaElement).value)}
          onBlur={save}
        />
      </label>
      <NoticeView notice={notice} />
    </div>
  );
}

/** Cuộc sống: tầm nhìn, cây mục tiêu, mốc, lĩnh vực (FR-LIFE-01..05). */
export function LifeScreen() {
  const { ctx } = usePlan();
  const [adding, setAdding] = useState(false);
  const names = settings(ctx).groupNames;
  return (
    <section class="life">
      <h1>{t('plan.life.title')}</h1>

      <section class="card" aria-labelledby="life-vision">
        <h2 id="life-vision">{t('plan.life.vision')}</h2>
        {GROUPS.map((g) => (
          <VisionField key={g} group={g} name={names[g]} />
        ))}
      </section>

      <section class="card" aria-labelledby="life-tree">
        <div class="screen-head">
          <h2 id="life-tree">{t('plan.life.tree')}</h2>
          {adding ? null : (
            <IconButton
              icon="＋"
              label={t('plan.life.addLongGoal')}
              tone="add"
              onClick={() => setAdding(true)}
            />
          )}
        </div>
        {adding ? (
          <LongGoalForm
            onSaved={(lg) => {
              setAdding(false);
              navigate(`/plan/longgoal/${lg.id}`);
            }}
            onCancel={() => setAdding(false)}
          />
        ) : null}
        <GoalTree />
      </section>

      <Milestones />
      <Areas />
    </section>
  );
}
