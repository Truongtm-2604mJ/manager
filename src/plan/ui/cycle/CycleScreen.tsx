import { useState } from 'preact/hooks';
import { navigate } from '../../../core/ui/router';
import { t, tryT } from '../../../core/i18n/i18n';
import type { Ymd } from '../../../core/util/date';
import type { Cycle, Goal, Group } from '../../model/types';
import { countDescendants, restoreCascade } from '../../service/cascade';
import { settings } from '../../service/context';
import {
  alignStart,
  closeCycle,
  cycleEnd,
  cycleStatus,
  deleteCycle,
  previewStartChange,
  reopenCycle,
  updateCycle,
} from '../../service/cycle';
import { progressIndex } from '../../service/progress';
import { cycleReviewAvailable } from '../../service/review';
import { GROUPS } from '../../service/score';
import { IconButton, Link, NoticeView, useRun } from '../common';
import { canAddInCycle } from '../add-rules';
import { usePlan } from '../plan-context';
import { ProgressTag } from '../ProgressTag';
import { useToday } from '../use-today';
import { CycleForm } from './CycleForm';
import { GoalForm } from './GoalForm';
import { GoalRationale } from './GoalRationale';
import { TacticForm } from './TacticForm';
import { countsText, fmtDate, isReadOnly, SHORT } from './cycle-util';
import { CycleTimeline } from '../timeline/CycleTimeline';
import { CycleMeters } from './CycleMeters';
import { CycleScoreGrid } from './CycleScoreGrid';
import { BackBar } from '../BackBar';
import { InfoTip } from '../InfoTip';

/** Đổi ngày bắt đầu: báo số việc ngày bị dời theo rồi mới hỏi xác nhận (FR-CYC-03). */
function StartChange({ cycle, onDone }: { cycle: Cycle; onDone(): void }) {
  const { ctx } = usePlan();
  const { notice, run, busy } = useRun();
  const [start, setStart] = useState<Ymd>(cycle.start);
  const [count, setCount] = useState<number | null>(null);
  const [ask, setAsk] = useState<Ymd | null>(null);
  const changed = start !== '' && start !== cycle.start;
  return (
    <div class="start-change">
      <label class="field">
        {t('plan.cycle.start')}
        <input
          type="date"
          value={start}
          onInput={(e) => {
            setStart((e.target as HTMLInputElement).value as Ymd);
            setCount(null);
            setAsk(null);
          }}
        />
      </label>
      {ask ? (
        <div role="group" class="confirm" aria-label={t('plan.cycle.start')}>
          <p>
            {t('plan.cycle.notAligned', {
              date: fmtDate(start, SHORT),
              aligned: fmtDate(ask, SHORT),
            })}
          </p>
          <div class="field-row">
            <button
              type="button"
              onClick={() => {
                setAsk(null);
                setCount(previewStartChange(ctx, cycle.id, start).dayTasks);
              }}
            >
              {t('plan.cycle.keepDate')}
            </button>
            <button
              type="button"
              onClick={() => {
                setStart(ask);
                setAsk(null);
                setCount(previewStartChange(ctx, cycle.id, ask).dayTasks);
              }}
            >
              {t('plan.cycle.alignBack')}
            </button>
          </div>
        </div>
      ) : count === null ? (
        <button
          type="button"
          disabled={!changed}
          onClick={() => {
            const a = alignStart(start, settings(ctx).firstDay);
            if (a.aligned) setAsk(a.date);
            else setCount(previewStartChange(ctx, cycle.id, start).dayTasks);
          }}
        >
          {t('plan.cycle.changeStart')}
        </button>
      ) : (
        <div role="group" class="confirm" aria-label={t('plan.cycle.changeStart')}>
          <p>{t('plan.cycle.startPreview', { count })}</p>
          <div class="field-row">
            <button
              type="button"
              class="primary"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await updateCycle(ctx, cycle.id, { start });
                  setCount(null);
                  onDone();
                  return t('plan.cycle.startChanged');
                })
              }
            >
              {t('plan.cycle.confirmStart')}
            </button>
            <button type="button" onClick={() => setCount(null)}>
              {t('plan.cycle.cancel')}
            </button>
          </div>
        </div>
      )}
      <NoticeView notice={notice} />
    </div>
  );
}

/** Xóa hai bước: lần một hiện số mục sẽ xóa kèm, lần hai mới xóa (FR-CYC-04). */
function DeleteCycle({
  cycle,
  onDeleted,
}: {
  cycle: Cycle;
  onDeleted(counts: Record<string, number>): void;
}) {
  const { ctx } = usePlan();
  const { notice, run, busy } = useRun();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" class="danger" onClick={() => setAsking(true)}>
        {t('plan.cycle.delete')}
      </button>
    );
  }
  const counts = countsText(countDescendants(ctx.store, 'cycles', cycle.id), tryT);
  return (
    <div role="group" class="confirm" aria-label={t('plan.cycle.delete')}>
      <p>{counts ? t('plan.cycle.deleteAsk', { counts }) : t('plan.cycle.deleteAskNone')}</p>
      <div class="field-row">
        <button
          type="button"
          class="danger"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              onDeleted(await deleteCycle(ctx, cycle.id));
            })
          }
        >
          {t('plan.cycle.confirmDelete')}
        </button>
        <button type="button" onClick={() => setAsking(false)}>
          {t('plan.cycle.cancel')}
        </button>
      </div>
      <NoticeView notice={notice} />
    </div>
  );
}

/** Chi tiết chu kỳ: sửa, đóng / mở lại, xóa, mục tiêu theo nhóm, bảng điểm 12 tuần (FR-CYC-01..06, FR-STAT-02). */
export function CycleScreen({ id }: { id: string }) {
  const { ctx } = usePlan();
  const today = useToday(ctx.now);
  const { notice, run, busy, setNotice } = useRun();
  const [deleted, setDeleted] = useState<{ name: string; counts: Record<string, number> } | null>(
    null,
  );
  const [adding, setAdding] = useState<Group | null>(null);
  const [addingTactic, setAddingTactic] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const cycle = ctx.store.get<Cycle>('cycles', id);

  if (!cycle) {
    return (
      <section class="cycle">
        <h1>{t('plan.cycle.title')}</h1>
        {deleted ? (
          <div role="status">
            <p>
              {(() => {
                const counts = countsText(deleted.counts, tryT);
                return counts
                  ? t('plan.cycle.deleted', { name: deleted.name, counts })
                  : t('plan.cycle.deletedNone', { name: deleted.name });
              })()}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await restoreCascade(ctx, 'cycles', id);
                  setDeleted(null);
                  return t('plan.cycle.restored');
                })
              }
            >
              {t('plan.cycle.undo')}
            </button>
          </div>
        ) : (
          <p role="alert">{t('plan.cycle.notFound')}</p>
        )}
        <NoticeView notice={notice} />
        <Link to="/plan/cycles">{t('plan.cycle.back')}</Link>
      </section>
    );
  }

  const s = settings(ctx);
  const readOnly = isReadOnly(cycle);
  const canAdd = canAddInCycle(cycle);
  const status = cycleStatus(cycle, today, false);
  const goals = ctx.store.all<Goal>('goals').filter((g) => g.cycleId === id);
  const prog = progressIndex(ctx);

  return (
    <section class="cycle">
      <BackBar title={cycle.name} parent="/plan/cycles">
        {readOnly ? null : (
          <button
            type="button"
            class="ib"
            aria-label={t('plan.cycle.edit')}
            title={t('plan.cycle.edit')}
            aria-expanded={editing}
            aria-controls="cycle-edit"
            onClick={() => setEditing((v) => !v)}
          >
            <span aria-hidden="true">✏️</span>
          </button>
        )}
      </BackBar>
      <section class="card">
        <p class="task-time">
          {t(`plan.cycle.status.${status}`)} ·{' '}
          {t('plan.cycle.range', {
            from: fmtDate(cycle.start, SHORT),
            to: fmtDate(cycleEnd(cycle), SHORT),
          })}
        </p>
        {readOnly ? <p role="status">{t('plan.cycle.readOnly')}</p> : null}
        <NoticeView notice={notice} />

        {cycle.vision ? <p>{cycle.vision}</p> : null}
        <CycleMeters cycle={cycle} today={today} />
        {readOnly ? null : (
          <>
            {editing ? (
              <div id="cycle-edit">
                <CycleForm
                  key={`${cycle.name}|${cycle.vision}|${cycle.thresholdWork}|${cycle.thresholdSelf}`}
                  cycle={cycle}
                  onSaved={() => {
                    setEditing(false);
                    setNotice({ text: t('plan.cycle.saved'), ok: true });
                  }}
                />
                <StartChange key={cycle.start} cycle={cycle} onDone={() => undefined} />
                <DeleteCycle
                  cycle={cycle}
                  onDeleted={(counts) => setDeleted({ name: cycle.name, counts })}
                />
              </div>
            ) : null}
          </>
        )}

        <div class="field-row">
          {readOnly ? (
            <button
              type="button"
              class="primary"
              disabled={busy}
              onClick={() => void run(() => reopenCycle(ctx, id))}
            >
              {t('plan.cycle.reopen')}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(() => closeCycle(ctx, id))}
            >
              {t('plan.cycle.close')}
            </button>
          )}
          {readOnly ? null : (
            <InfoTip
              title={t('plan.info.cycleClose.title')}
              text={t('plan.info.cycleClose.text')}
            />
          )}
        </div>
        {cycleReviewAvailable(ctx, id, today) ? (
          <Link to={`/plan/cycle/${id}/review`}>{t('plan.cycle.review')}</Link>
        ) : null}
      </section>

      <section class="card">
        <h2>{t('plan.cycle.goals')}</h2>
        {GROUPS.map((g) => {
          const list = goals.filter((x) => x.group === g);
          return (
            <section key={g} class="goal-group" aria-label={s.groupNames[g]}>
              <div class="heading-row group-head">
                <h3>{s.groupNames[g]}</h3>
                {!canAdd || adding === g ? null : (
                  <IconButton
                    icon="＋"
                    tone="add"
                    label={t('plan.goal.addIn', { group: s.groupNames[g] })}
                    onClick={() => setAdding(g)}
                  />
                )}
              </div>
              {list.length === 0 ? (
                <p class="task-time">{t('plan.cycle.noGoals')}</p>
              ) : (
                <ul class="plain">
                  {list.map((x) => (
                    <li key={x.id}>
                      <div class="row-main">
                        <Link to={`/plan/goal/${x.id}`}>{x.name}</Link>
                        {!canAdd || addingTactic === x.id ? null : (
                          <IconButton
                            icon="＋"
                            label={t('plan.goal.addTacticFor', { goal: x.name })}
                            onClick={() => setAddingTactic(x.id)}
                          />
                        )}
                      </div>
                      <p class="meta row-meta">
                        <ProgressTag progress={prog.of('goals', x.id)} />
                      </p>
                      <GoalRationale goal={x} />
                      {!canAdd || addingTactic !== x.id ? null : (
                        <TacticForm
                          defaultGoalId={x.id}
                          onSaved={(saved) => {
                            setAddingTactic(null);
                            navigate(`/plan/tactic/${saved.id}`);
                          }}
                          onCancel={() => setAddingTactic(null)}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {!canAdd ? null : adding === g ? (
                <GoalForm
                  cycleId={id}
                  group={g}
                  onSaved={(saved) => {
                    setAdding(null);
                    navigate(`/plan/goal/${saved.id}`);
                  }}
                  onCancel={() => setAdding(null)}
                />
              ) : null}
            </section>
          );
        })}
      </section>

      <section class="card">
        <div class="heading-row">
          <h2>{t('plan.cycle.scoreTitle')}</h2>
          <InfoTip title={t('plan.info.cycleScore.title')} text={t('plan.info.cycleScore.text')} />
        </div>
        <CycleScoreGrid cycle={cycle} />
        <details class="timeline-fold">
          <summary>{t('plan.cycle.timeline')}</summary>
          <CycleTimeline cycle={cycle} />
        </details>
      </section>
    </section>
  );
}
