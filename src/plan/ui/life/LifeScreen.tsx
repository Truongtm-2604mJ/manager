import { t } from '../../../core/i18n/i18n';
import { goalTree, orphanTree, sortedAreas, unlinkedGoals } from '../../service/life';
import { progressIndex } from '../../service/progress';
import { usePlan } from '../plan-context';
import { AreaCard } from './AreaCard';
import { Areas } from './Areas';
import { GoalItem, PlanTree } from './GoalTree';
import { Milestones } from './Milestones';

/** Cuộc sống: một thẻ cho mỗi mặt, kế hoạch chưa có mặt, mục tiêu chưa gắn; quản lý mặt và mốc ở cuối (FR-LIFE-01..05). */
export function LifeScreen() {
  const { ctx } = usePlan();
  const prog = progressIndex(ctx);
  const orphans = orphanTree(ctx);
  const unlinked = unlinkedGoals(ctx);
  return (
    <section class="life">
      <h1>{t('plan.life.title')}</h1>

      {sortedAreas(ctx).map((area) => (
        <AreaCard key={area.id} area={area} nodes={goalTree(ctx, area.id)} prog={prog} />
      ))}

      {orphans.length > 0 ? (
        <section class="card" aria-labelledby="life-orphans">
          <h2 id="life-orphans">{t('plan.life.areaMissing')}</h2>
          <PlanTree nodes={orphans} prog={prog} />
        </section>
      ) : null}

      {unlinked.length > 0 ? (
        <section class="card" aria-labelledby="life-unlinked">
          <h2 id="life-unlinked">{t('plan.life.unlinked', { n: unlinked.length })}</h2>
          <ul class="plain tree goal-tree">
            {unlinked.map((g) => (
              <GoalItem key={g.id} goal={g} prog={prog} />
            ))}
          </ul>
        </section>
      ) : null}

      <details class="manage-fold">
        <summary>{t('plan.life.manage')}</summary>
        <Milestones />
        <Areas />
      </details>
    </section>
  );
}
