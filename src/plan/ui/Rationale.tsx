import { t } from '../../core/i18n/i18n';
import { navigate } from '../../core/ui/router';
import type { DayTask, Goal, Tactic, WeekTask } from '../model/types';
import { ChainNav } from './ChainNav';
import { usePlan } from './plan-context';

/** Khung lý do: việc này phục vụ điều gì. Có đường dẫn thì bấm để sang mục cha (FR-GOAL-07, FR-NAV-01). */
export function Rationale({ name, sub, path }: { name?: string; sub?: string; path?: string }) {
  const body = (
    <>
      <strong>{name ? t('plan.goal.serves', { name }) : t('plan.goal.servesNone')}</strong>
      {sub ? <span>{sub}</span> : null}
    </>
  );
  if (!path) return <p class="rationale">{body}</p>;
  return (
    <a
      class="rationale"
      href={`#${path}`}
      onClick={(e) => {
        e.preventDefault();
        navigate(path);
      }}
    >
      {body}
      <span class="rationale-go" aria-hidden="true">
        ›
      </span>
    </a>
  );
}

/** Lý do của việc tuần / việc ngày: mục tiêu 12 tuần nó phục vụ; chuỗi cha đầy đủ gập lại bên dưới. */
export function TaskRationale({ table, id }: { table: 'weekTasks' | 'dayTasks'; id: string }) {
  const { ctx } = usePlan();
  const s = ctx.store;
  const weekTaskId =
    table === 'weekTasks' ? id : (s.get<DayTask>('dayTasks', id)?.weekTaskId ?? '');
  const wt = s.get<WeekTask>('weekTasks', weekTaskId);
  const tactic = wt ? s.get<Tactic>('tactics', wt.tacticId) : undefined;
  const goal = tactic ? s.get<Goal>('goals', tactic.goalId) : undefined;
  return (
    <>
      {goal ? <Rationale name={goal.name} sub={goal.why} path={`/plan/goal/${goal.id}`} /> : null}
      <details class="more-fields">
        <summary>{t('plan.chain.all')}</summary>
        <ChainNav table={table} id={id} />
      </details>
    </>
  );
}
