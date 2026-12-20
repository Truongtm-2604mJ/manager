import { useEffect, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import { navigate } from '../../../core/ui/router';
import type { Cycle } from '../../model/types';
import { cycleEnd, cycleStatus, type CycleStatus } from '../../service/cycle';
import { usePlan } from '../plan-context';
import { useToday } from '../use-today';
import { IconButton } from '../common';
import { CycleGoals } from './CycleGoals';
import { CycleForm } from './CycleForm';
import { CycleMeters } from './CycleMeters';
import { CycleScoreGrid } from './CycleScoreGrid';
import { WeekList } from './WeekList';
import { fmtDate, newCycleRequest, SHORT, STATUS_ORDER } from './cycle-util';

/** Danh sách chu kỳ theo trạng thái (FR-CYC-01) và nút thêm chu kỳ. */
export function CyclesScreen() {
  const { ctx } = usePlan();
  const today = useToday(ctx.now);
  // Yêu cầu mở tạo chu kỳ từ màn tổng kết: đọc một lần khi mở, xóa khi gỡ màn.
  const [requested] = useState(() => newCycleRequest.value);
  const [adding, setAdding] = useState(requested !== null);
  useEffect(
    () => () => {
      newCycleRequest.value = null;
    },
    [],
  );
  const cycles = ctx.store.all<Cycle>('cycles');
  const groups = new Map<CycleStatus, Cycle[]>(STATUS_ORDER.map((k) => [k, []]));
  for (const c of cycles) groups.get(cycleStatus(c, today, false))?.push(c);
  for (const list of groups.values()) list.sort((a, b) => b.start.localeCompare(a.start));

  return (
    <section class="cycles-screen">
      <div class="screen-head">
        <h1>{t('plan.cycle.title')}</h1>
        {adding ? null : (
          <IconButton
            icon="＋"
            label={t('plan.cycle.add')}
            tone="add"
            onClick={() => setAdding(true)}
          />
        )}
      </div>
      {adding ? (
        <CycleForm
          initialStart={requested ?? undefined}
          onCancel={() => {
            newCycleRequest.value = null;
            setAdding(false);
          }}
          onSaved={(c) => {
            setAdding(false);
            navigate(`/plan/cycle/${c.id}`);
          }}
        />
      ) : null}
      {cycles.length === 0 ? <p>{t('plan.cycle.empty')}</p> : null}
      {STATUS_ORDER.map((k) => {
        const list = groups.get(k) ?? [];
        if (list.length === 0) return null;
        return (
          <section key={k} class="cycle-group" aria-labelledby={`cycle-group-${k}`}>
            <h2 id={`cycle-group-${k}`}>{t(`plan.cycle.status.${k}`)}</h2>
            <ul class="plain">
              {list.map((c) => (
                <li key={c.id}>
                  {k === 'running' || k === 'review' ? (
                    <section class="card cycle-card" aria-label={c.name}>
                      <h3>
                        <CycleLink c={c} />
                      </h3>
                      <CycleMeters cycle={c} today={today} />
                      <CycleGoals cycle={c} level={4} />
                      <CycleScoreGrid cycle={c} />
                      <WeekList cycle={c} />
                    </section>
                  ) : (
                    <CycleLink c={c} />
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </section>
  );
}

function CycleLink({ c }: { c: Cycle }) {
  return (
    <a
      href={`#/plan/cycle/${c.id}`}
      class="quick-link cycle-link"
      onClick={(e) => {
        e.preventDefault();
        navigate(`/plan/cycle/${c.id}`);
      }}
    >
      <strong>{c.name}</strong>
      <span class="task-time">
        {t('plan.cycle.range', {
          from: fmtDate(c.start, SHORT),
          to: fmtDate(cycleEnd(c), SHORT),
        })}
      </span>
    </a>
  );
}
