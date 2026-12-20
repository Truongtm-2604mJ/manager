import { useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Area, Cycle, Goal, LongGoal, Milestone } from '../../model/types';
import { deleteLongGoal, setLongGoalNow } from '../../service/life';
import { endOf, startOf } from '../../service/time-spent';
import { ChainNav } from '../ChainNav';
import { navigate } from '../../../core/ui/router';
import { IconButton, Link, NoticeView, useRun } from '../common';
import { progressIndex } from '../../service/progress';
import { ProgressTag } from '../ProgressTag';
import { Facts, reflectRows } from '../Reflect';
import { CurrentUpdate, ProgressBar } from '../cycle/GoalScreen';
import { fmtDate, SHORT } from '../cycle/cycle-util';
import { LongGoalForm } from './LongGoalForm';
import { LongGoalMeters } from './GoalTree';
import { PlanCycleGoal } from './PlanCycleGoal';
import { usePlan } from '../plan-context';
import { BackBar } from '../BackBar';

const STATUS_KEY = {
  active: 'plan.longgoal.statusActive',
  achieved: 'plan.longgoal.statusAchieved',
  dropped: 'plan.longgoal.statusDropped',
} as const;

/** Xóa hai bước: báo trước số mục con được giữ nhưng mất liên kết (FR-LIFE-04). */
function DeleteLongGoal({
  lg,
  onDeleted,
}: {
  lg: LongGoal;
  onDeleted(unlinkedChildren: number): void;
}) {
  const { ctx } = usePlan();
  const { notice, run, busy } = useRun();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" class="danger" onClick={() => setAsking(true)}>
        {t('plan.longgoal.delete')}
      </button>
    );
  }
  const children = ctx.store.all<LongGoal>('longGoals').filter((g) => g.parentId === lg.id).length;
  const goals = ctx.store.all<Goal>('goals').filter((g) => g.longGoalId === lg.id).length;
  return (
    <div role="group" class="confirm" aria-label={t('plan.longgoal.delete')}>
      <p>{t('plan.longgoal.deleteAsk', { children, goals })}</p>
      <div class="field-row">
        <button
          type="button"
          class="danger"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              onDeleted((await deleteLongGoal(ctx, lg.id)).unlinkedChildren);
            })
          }
        >
          {t('plan.longgoal.confirmDelete')}
        </button>
        <button type="button" onClick={() => setAsking(false)}>
          {t('plan.longgoal.cancel')}
        </button>
      </div>
      <NoticeView notice={notice} />
    </div>
  );
}

/** Màn mục tiêu dài hạn: sửa, con, mục tiêu 12 tuần kèm tiến độ, xóa (FR-LIFE-04, FR-LIFE-05). */
export function LongGoalScreen({ id }: { id: string }) {
  const { ctx } = usePlan();
  const { notice, setNotice } = useRun();
  const [editing, setEditing] = useState(false);
  const [addingChild, setAddingChild] = useState(false);
  const [deleted, setDeleted] = useState<{ name: string; n: number } | null>(null);
  const lg = ctx.store.get<LongGoal>('longGoals', id);

  if (!lg) {
    return (
      <section class="longgoal">
        <h1>{t('plan.longgoal.title')}</h1>
        {deleted ? (
          <p role="status">{t('plan.longgoal.deleted', { name: deleted.name, n: deleted.n })}</p>
        ) : (
          <p role="alert">{t('plan.longgoal.notFound')}</p>
        )}
        <Link to="/plan/life">{t('plan.longgoal.back')}</Link>
      </section>
    );
  }

  const ms = ctx.store.get<Milestone>('milestones', lg.milestoneId);
  const area = lg.areaId ? ctx.store.get<Area>('areas', lg.areaId) : undefined;
  const parent = lg.parentId ? ctx.store.get<LongGoal>('longGoals', lg.parentId) : undefined;
  const kids = ctx.store.all<LongGoal>('longGoals').filter((g) => g.parentId === id);
  const goals = ctx.store.all<Goal>('goals').filter((g) => g.longGoalId === id);
  const prog = progressIndex(ctx);
  const end = endOf(ctx, lg);
  const metric =
    lg.metricTo == null
      ? null
      : t('plan.longgoal.metricLine', {
          from: lg.metricFrom ?? '—',
          now: lg.metricNow ?? '—',
          to: lg.metricTo,
          unit: lg.unit ?? '',
        });

  return (
    <section class="longgoal">
      <BackBar title={lg.name} parent="/plan/life" />
      <section class="card">
        <p class="task-time">
          {[area?.name, ms?.name, t(STATUS_KEY[lg.status])].filter(Boolean).join(' · ')}
        </p>
        <NoticeView notice={notice} />
        {editing ? (
          <LongGoalForm
            key={lg.updatedAt}
            longGoal={lg}
            onSaved={() => {
              setEditing(false);
              setNotice({ text: t('plan.longgoal.saved'), ok: true });
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <div>
            <LongGoalMeters longGoal={lg} prog={prog} />
            <Facts
              rows={[
                [t('plan.longgoal.why'), lg.why],
                [t('plan.longgoal.startOn'), fmtDate(startOf(lg), SHORT)],
                [t('plan.longgoal.due'), end ? fmtDate(end, SHORT) : null],
                [t('plan.longgoal.criteria'), lg.criteria],
                [t('plan.longgoal.metric'), metric],
                ...reflectRows(lg),
              ]}
            />
            {lg.metricTo == null ? null : (
              <CurrentUpdate
                key={`${lg.metricNow}`}
                current={lg.metricNow ?? null}
                onSave={(v) => setLongGoalNow(ctx, id, v)}
              />
            )}
            {parent ? (
              <p>
                {t('plan.longgoal.parent')}:{' '}
                <Link to={`/plan/longgoal/${parent.id}`}>{parent.name}</Link>
              </p>
            ) : null}
            <button type="button" onClick={() => setEditing(true)}>
              {t('plan.longgoal.edit')}
            </button>
          </div>
        )}
      </section>

      <section class="card">
        <div class="screen-head">
          <h2>{t('plan.longgoal.children')}</h2>
          {addingChild ? null : (
            <IconButton
              icon="＋"
              label={t('plan.longgoal.addChild')}
              tone="add"
              onClick={() => setAddingChild(true)}
            />
          )}
        </div>
        {addingChild ? (
          <LongGoalForm
            parentId={lg.id}
            areaId={lg.areaId}
            onSaved={(kid) => {
              setAddingChild(false);
              navigate(`/plan/longgoal/${kid.id}`);
            }}
            onCancel={() => setAddingChild(false)}
          />
        ) : null}
        {kids.length === 0 ? (
          <p class="task-time">{t('plan.longgoal.noChildren')}</p>
        ) : (
          <ul class="plain">
            {kids.map((k) => (
              <li key={k.id}>
                <Link to={`/plan/longgoal/${k.id}`}>{k.name}</Link>{' '}
                <ProgressTag progress={prog.of('longGoals', k.id)} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section class="card">
        <h2>{t('plan.longgoal.goals')}</h2>
        {goals.length === 0 ? (
          <p class="task-time">{t('plan.longgoal.noGoals')}</p>
        ) : (
          <ul class="plain">
            {goals.map((g) => {
              const cycle = ctx.store.get<Cycle>('cycles', g.cycleId);
              return (
                <li key={g.id}>
                  <Link to={`/plan/goal/${g.id}`}>{g.name}</Link>
                  {cycle ? <small class="task-time"> · {cycle.name}</small> : null}{' '}
                  <ProgressTag progress={prog.of('goals', g.id)} />
                  <ProgressBar goal={g} />
                </li>
              );
            })}
          </ul>
        )}
        {lg.status === 'active' ? <PlanCycleGoal longGoal={lg} /> : null}
      </section>

      <section class="card">
        <ChainNav table="longGoals" id={id} />
        <DeleteLongGoal lg={lg} onDeleted={(n) => setDeleted({ name: lg.name, n })} />
      </section>
    </section>
  );
}
