import { t } from '../../../core/i18n/i18n';
import { navigate } from '../../../core/ui/router';
import type { Group } from '../../model/types';
import { settings } from '../../service/context';
import { weekOf } from '../../service/cycle';
import { weekTable, GROUPS, type WeekScore } from '../../service/score';
import type { Cycle } from '../../model/types';
import { usePlan } from '../plan-context';
import { useToday } from '../use-today';

const pct = (n: number): number => Math.round(n);

/** Thanh sức chứa: nền, phần đầy đến `value`%, vạch đứng ở `threshold`%. Chữ Đạt / Chưa đạt / — đi kèm, không dựa vào màu (FR-STAT-02). */
function CapacityBar({ s, label, status }: { s: WeekScore; label: string; status: string }) {
  const value = s.value === null ? 0 : Math.min(100, Math.max(0, s.value));
  const threshold = Math.min(100, Math.max(0, s.threshold));
  return (
    <span
      class="cap"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={s.value === null ? undefined : pct(s.value)}
      aria-valuetext={status}
    >
      <span class="cap-fill" style={{ width: `${value}%` }} />
      <span class="cap-tick" style={{ left: `${threshold}%` }} />
    </span>
  );
}

function Cell({ g, week, s, name }: { g: Group; week: number; s: WeekScore; name: string }) {
  const status =
    s.value === null || s.passed === null
      ? t('plan.cycle.none')
      : t('plan.cycle.cell', {
          percent: pct(s.value),
          status: s.passed ? t('plan.week.passed') : t('plan.week.notYet'),
        });
  return (
    <td class={`score-cell score-cell-${g}`} data-passed={String(s.passed)}>
      <span class="cap-text">{status}</span>
      <CapacityBar
        s={s}
        status={status}
        label={t('plan.cycle.barLabel', {
          name,
          week,
          text: status,
          threshold: pct(s.threshold),
        })}
      />
    </td>
  );
}

/** Bảng điểm 12 tuần của một chu kỳ: mỗi tuần một hàng, hai ô nhóm gọn để vừa màn 360 px. */
export function ScoreTable({ cycle }: { cycle: Cycle }) {
  const { ctx } = usePlan();
  const today = useToday(ctx.now);
  const names = settings(ctx).groupNames;
  const current = weekOf(cycle, today);
  const rows = weekTable(ctx, cycle.id);
  return (
    <div class="score-table-wrap">
      <table class="score-table">
        <caption>{t('plan.cycle.scoreCaption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('plan.cycle.weekCol')}</th>
            {GROUPS.map((g) => (
              <th key={g} scope="col">
                {names[g]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.week} aria-current={current === r.week ? 'true' : undefined}>
              <th scope="row">
                <a
                  href={`#/plan/week/${cycle.id}/${r.week}`}
                  class="week-link"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(`/plan/week/${cycle.id}/${r.week}`);
                  }}
                >
                  {r.week}
                </a>
              </th>
              {GROUPS.map((g) => (
                <Cell key={g} g={g} week={r.week} s={r[g]} name={names[g]} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p class="task-time">{t('plan.cycle.legend')}</p>
    </div>
  );
}
