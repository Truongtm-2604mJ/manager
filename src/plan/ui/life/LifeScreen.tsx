import { useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import { navigate } from '../../../core/ui/router';
import type { Group, Vision } from '../../model/types';
import { settings } from '../../service/context';
import { setVision } from '../../service/life';
import { GROUPS } from '../../service/score';
import { AddText, NoticeView, useRun } from '../common';
import { usePlan } from '../plan-context';
import { Areas } from './Areas';
import { GoalTree } from './GoalTree';
import { LongGoalForm } from './LongGoalScreen';
import { Milestones } from './Milestones';

function VisionField({ group, name }: { group: Group; name: string }) {
  const { ctx } = usePlan();
  const { notice, run, busy } = useRun();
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
      <button
        type="button"
        disabled={busy}
        aria-label={`${t('plan.life.visionSave')}: ${name}`}
        onClick={() =>
          void run(async () => {
            await setVision(ctx, group, text);
            setEdit(null);
            return t('plan.life.visionSaved');
          })
        }
      >
        {t('plan.life.visionSave')}
      </button>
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
        <h2 id="life-tree">{t('plan.life.tree')}</h2>
        {adding ? (
          <LongGoalForm
            onSaved={(lg) => {
              setAdding(false);
              navigate(`/plan/longgoal/${lg.id}`);
            }}
            onCancel={() => setAdding(false)}
          />
        ) : (
          <button type="button" onClick={() => setAdding(true)}>
            <AddText>{t('plan.life.addLongGoal')}</AddText>
          </button>
        )}
        <GoalTree />
      </section>

      <Milestones />
      <Areas />
    </section>
  );
}
