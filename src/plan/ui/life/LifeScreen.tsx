import { useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import { navigate } from '../../../core/ui/router';
import { IconButton } from '../common';
import { Areas } from './Areas';
import { GoalTree } from './GoalTree';
import { LongGoalForm } from './LongGoalScreen';
import { Milestones } from './Milestones';

/** Cuộc sống: cây kế hoạch, mốc, mặt (FR-LIFE-01..05). */
export function LifeScreen() {
  const [adding, setAdding] = useState(false);
  return (
    <section class="life">
      <h1>{t('plan.life.title')}</h1>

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
