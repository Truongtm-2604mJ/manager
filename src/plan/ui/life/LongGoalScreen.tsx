import { useRef, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Ymd } from '../../../core/util/date';
import type { Area, Cycle, Goal, LongGoal, LongGoalStatus, Milestone } from '../../model/types';
import { deleteLongGoal, saveLongGoal, sortedAreas } from '../../service/life';
import { ChainNav } from '../ChainNav';
import { navigate } from '../../../core/ui/router';
import { IconButton, Link, NoticeView, useRun } from '../common';
import { progressIndex } from '../../service/progress';
import { ProgressTag } from '../ProgressTag';
import { ProgressBar } from '../cycle/GoalScreen';
import { errorText } from '../errors';
import { usePlan } from '../plan-context';
import { BackBar } from '../BackBar';

const text = (e: Event): string =>
  (e.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;

const STATUSES: LongGoalStatus[] = ['active', 'achieved', 'dropped'];
const STATUS_KEY = {
  active: 'plan.longgoal.statusActive',
  achieved: 'plan.longgoal.statusAchieved',
  dropped: 'plan.longgoal.statusDropped',
} as const;

/** Mốc theo thứ tự đã sắp (order), để chọn trong biểu mẫu. */
export function sortedMilestones(milestones: Milestone[]): Milestone[] {
  return [...milestones].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

/** Số năm của mốc để so dài ngắn; `null` (cả đời) dài nhất, cùng quy tắc với service. */
const span = (m: Milestone | undefined): number => (!m ? 0 : m.years === null ? Infinity : m.years);

/** Cha hợp lệ (được khác mặt): mốc dài hơn hẳn mốc đã chọn, không phải chính nó hay con cháu của nó. */
function validParents(
  ctx: ReturnType<typeof usePlan>['ctx'],
  milestoneId: string,
  selfId?: string,
): LongGoal[] {
  const all = ctx.store.all<LongGoal>('longGoals');
  const banned = new Set<string>(selfId ? [selfId] : []);
  for (let grew = true; grew;) {
    grew = false;
    for (const g of all)
      if (g.parentId && banned.has(g.parentId) && !banned.has(g.id)) {
        banned.add(g.id);
        grew = true;
      }
  }
  const mine = span(ctx.store.get<Milestone>('milestones', milestoneId));
  return all.filter(
    (l) => !banned.has(l.id) && span(ctx.store.get<Milestone>('milestones', l.milestoneId)) > mine,
  );
}

/**
 * Biểu mẫu kế hoạch dài hạn (FR-LIFE-04). Chỉ nhận id còn tồn tại. Tạo mới có thể điền sẵn `areaId`
 * (＋ trên thẻ mặt) và `parentId` (thêm kế hoạch con; mốc mặc định là mốc dài nhất vẫn ngắn hơn cha).
 */
export function LongGoalForm({
  longGoal,
  areaId,
  parentId,
  onSaved,
  onCancel,
}: {
  longGoal?: LongGoal;
  areaId?: string;
  parentId?: string;
  onSaved(g: LongGoal): void;
  onCancel(): void;
}) {
  const { ctx } = usePlan();
  const milestones = sortedMilestones(ctx.store.all<Milestone>('milestones'));
  const [name, setName] = useState(longGoal?.name ?? '');
  const [why, setWhy] = useState(longGoal?.why ?? '');
  const presetParent = parentId ? ctx.store.get<LongGoal>('longGoals', parentId) : undefined;
  const [milestone, setMilestone] = useState(() => {
    if (longGoal && milestones.some((m) => m.id === longGoal.milestoneId))
      return longGoal.milestoneId;
    if (presetParent) {
      const limit = span(ctx.store.get<Milestone>('milestones', presetParent.milestoneId));
      const shorter = milestones.filter((m) => span(m) < limit);
      const longest = shorter.reduce<Milestone | undefined>(
        (best, m) => (!best || span(m) > span(best) ? m : best),
        undefined,
      );
      if (longest) return longest.id;
    }
    return milestones[0]?.id ?? '';
  });
  const [parent, setParent] = useState(() => {
    const id = longGoal?.parentId ?? presetParent?.id;
    return id && ctx.store.get<LongGoal>('longGoals', id) ? id : '';
  });
  const areas = sortedAreas(ctx);
  // Kế hoạch có mặt đã mất: để trống cho người dùng chọn, không tự đổi sang mặt đầu tiên.
  const [area, setArea] = useState(() => {
    const want = longGoal ? longGoal.areaId : (areaId ?? presetParent?.areaId);
    if (want && areas.some((a) => a.id === want)) return want;
    return longGoal ? '' : (areas[0]?.id ?? '');
  });
  const [due, setDue] = useState<string>(longGoal?.due ?? '');
  const [status, setStatus] = useState<LongGoalStatus>(longGoal?.status ?? 'active');
  const [parentCleared, setParentCleared] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const busy = useRef(false);

  const parents = validParents(ctx, milestone, longGoal?.id);

  const changeMilestone = (id: string): void => {
    setMilestone(id);
    const ok = validParents(ctx, id, longGoal?.id).some((l) => l.id === parent);
    if (parent && !ok) {
      setParent('');
      setParentCleared(true);
    }
  };

  const submit = async (e: Event): Promise<void> => {
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    try {
      const saved = await saveLongGoal(ctx, {
        id: longGoal?.id,
        milestoneId: milestone,
        areaId: area,
        parentId: parent || null,
        name,
        why,
        due: (due || null) as Ymd | null,
        status,
      });
      setError(null);
      onSaved(saved);
    } catch (err) {
      setError(errorText(err));
    } finally {
      busy.current = false;
    }
  };

  return (
    <form class="goal-form" onSubmit={(e) => void submit(e)}>
      {milestones.length === 0 ? <p role="note">{t('plan.longgoal.needMilestone')}</p> : null}
      {parentCleared ? <p role="note">{t('plan.longgoal.parentCleared')}</p> : null}
      <label class="field">
        {t('plan.longgoal.area')}
        <select value={area} onChange={(e) => setArea(text(e))}>
          {area === '' ? <option value="">{t('plan.longgoal.areaPick')}</option> : null}
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <label class="field">
        {t('plan.longgoal.name')}
        <input value={name} onInput={(e) => setName(text(e))} />
      </label>
      <label class="field">
        {t('plan.longgoal.why')}
        <textarea value={why} onInput={(e) => setWhy(text(e))} />
      </label>
      <label class="field">
        {t('plan.longgoal.milestone')}
        <select value={milestone} onChange={(e) => changeMilestone(text(e))}>
          {milestones.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <label class="field">
        {t('plan.longgoal.parent')}
        <select value={parent} onChange={(e) => setParent(text(e))}>
          <option value="">{t('plan.longgoal.parentNone')}</option>
          {parents.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      <label class="field">
        {t('plan.longgoal.due')}
        <input type="date" value={due} onInput={(e) => setDue(text(e))} />
      </label>
      <label class="field">
        {t('plan.longgoal.status')}
        <select value={status} onChange={(e) => setStatus(text(e) as LongGoalStatus)}>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(STATUS_KEY[s])}
            </option>
          ))}
        </select>
      </label>
      {error ? (
        <p role="alert">
          {error.message}
          {error.code ? <small> ({error.code})</small> : null}
        </p>
      ) : null}
      <div class="field-row">
        <button type="submit" class="big" disabled={milestones.length === 0 || areas.length === 0}>
          {longGoal ? t('plan.longgoal.save') : t('plan.longgoal.create')}
        </button>
        <button type="button" onClick={onCancel}>
          {t('plan.longgoal.cancel')}
        </button>
      </div>
    </form>
  );
}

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

  return (
    <section class="longgoal">
      <BackBar title={lg.name} parent="/plan/life" />
      <section class="card">
        <p class="task-time">
          {[area?.name, ms?.name, t(STATUS_KEY[lg.status])].filter(Boolean).join(' · ')}
          {lg.due ? ` · ${lg.due}` : ''}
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
            <p>
              <ProgressTag progress={prog.of('longGoals', id)} />
            </p>
            {lg.why ? <p>{lg.why}</p> : null}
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
      </section>

      <section class="card">
        <ChainNav table="longGoals" id={id} />
        <DeleteLongGoal lg={lg} onDeleted={(n) => setDeleted({ name: lg.name, n })} />
      </section>
    </section>
  );
}
