import { useRef, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Area, Goal, Group, LongGoal } from '../../model/types';
import { settings } from '../../service/context';
import { saveGoal } from '../../service/goal';
import { GROUPS } from '../../service/score';
import { errorText } from '../errors';
import { usePlan } from '../plan-context';

const text = (e: Event): string => (e.target as HTMLInputElement | HTMLTextAreaElement).value;

/** Số nhập dạng chữ: trống = null; không phải số = undefined (báo lỗi). */
function parseNum(s: string): number | null | undefined {
  const v = s.trim().replace(',', '.');
  if (v === '') return null;
  return /^-?\d+([.]\d+)?$/.test(v) ? Number(v) : undefined;
}

const show = (n: number | null | undefined): string => (n == null ? '' : String(n));

/** Biểu mẫu mục tiêu (FR-GOAL-01). Cha dài hạn là tùy chọn và chỉ liệt kê cùng nhóm; nhóm đã đủ 3 mục tiêu thì nhắc mà vẫn lưu (FR-GOAL-02). */
export function GoalForm({
  cycleId,
  group: initialGroup,
  goal,
  onSaved,
  onCancel,
}: {
  cycleId: string;
  group: Group;
  goal?: Goal;
  onSaved(g: Goal): void;
  onCancel(): void;
}) {
  const { ctx } = usePlan();
  const [name, setName] = useState(goal?.name ?? '');
  const [why, setWhy] = useState(goal?.why ?? '');
  const [metric, setMetric] = useState(goal?.metric ?? '');
  const [start, setStart] = useState(show(goal?.start));
  const [current, setCurrent] = useState(show(goal?.current));
  const [target, setTarget] = useState(show(goal?.target));
  const [unit, setUnit] = useState(goal?.unit ?? '');
  const [group, setGroup] = useState<Group>(initialGroup);
  // Chỉ nhận id còn tồn tại: liên kết đã mất (xóa từ máy khác) thì coi như chưa gắn.
  const [parent, setParent] = useState(
    goal?.longGoalId && ctx.store.get<LongGoal>('longGoals', goal.longGoalId)
      ? goal.longGoalId
      : '',
  );
  const [area, setArea] = useState(
    goal?.areaId && ctx.store.get<Area>('areas', goal.areaId) ? goal.areaId : '',
  );
  const [dropped, setDropped] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const busy = useRef(false);

  const longGoals = ctx.store.all<LongGoal>('longGoals').filter((l) => l.group === group);
  const areas = ctx.store.all<Area>('areas').filter((a) => a.group === group);
  const others = ctx.store
    .all<Goal>('goals')
    .filter((g) => g.cycleId === cycleId && g.group === group && g.id !== goal?.id).length;

  const changeGroup = (g: Group): void => {
    setGroup(g);
    const lg = parent ? ctx.store.get<LongGoal>('longGoals', parent) : undefined;
    const ar = area ? ctx.store.get<Area>('areas', area) : undefined;
    const drop = (lg && lg.group !== g) || (ar && ar.group !== g);
    if (lg && lg.group !== g) setParent('');
    if (ar && ar.group !== g) setArea('');
    setDropped(Boolean(drop));
  };

  const submit = async (e: Event): Promise<void> => {
    e.preventDefault();
    if (busy.current) return;
    const nums = [parseNum(start), parseNum(current), parseNum(target)];
    if (nums.some((n) => n === undefined)) {
      setError({ message: t('plan.goal.badNumber') });
      return;
    }
    busy.current = true;
    try {
      const { goal: saved } = await saveGoal(ctx, {
        id: goal?.id,
        cycleId,
        group,
        name,
        why,
        metric,
        start: nums[0],
        current: nums[1],
        target: nums[2],
        unit,
        longGoalId: parent || null,
        areaId: area || null,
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
      {others >= 3 ? <p role="note">{t('plan.goal.tooMany', { count: others })}</p> : null}
      {goal ? (
        <label class="field">
          {t('plan.goal.group')}
          <select value={group} onChange={(e) => changeGroup(text(e) as Group)}>
            {GROUPS.map((g) => (
              <option key={g} value={g}>
                {settings(ctx).groupNames[g]}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {dropped ? <p role="note">{t('plan.goal.droppedParent')}</p> : null}
      <label class="field">
        {t('plan.goal.name')}
        <input value={name} onInput={(e) => setName(text(e))} />
      </label>
      <label class="field">
        {t('plan.goal.why')}
        <textarea value={why} onInput={(e) => setWhy(text(e))} />
      </label>
      <label class="field">
        {t('plan.goal.metric')}
        <input value={metric} onInput={(e) => setMetric(text(e))} />
      </label>
      <div class="field-row">
        <label class="field">
          {t('plan.goal.startValue')}
          <input type="text" inputMode="decimal" value={start} onInput={(e) => setStart(text(e))} />
        </label>
        <label class="field">
          {t('plan.goal.currentValue')}
          <input
            type="text"
            inputMode="decimal"
            value={current}
            onInput={(e) => setCurrent(text(e))}
          />
        </label>
        <label class="field">
          {t('plan.goal.targetValue')}
          <input
            type="text"
            inputMode="decimal"
            value={target}
            onInput={(e) => setTarget(text(e))}
          />
        </label>
        <label class="field">
          {t('plan.goal.unit')}
          <input value={unit} onInput={(e) => setUnit(text(e))} />
        </label>
      </div>
      <label class="field">
        {t('plan.goal.parent')}
        <select value={parent} onChange={(e) => setParent(text(e))}>
          <option value="">{t('plan.goal.parentNone')}</option>
          {longGoals.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      <label class="field">
        {t('plan.goal.area')}
        <select value={area} onChange={(e) => setArea(text(e))}>
          <option value="">{t('plan.goal.areaNone')}</option>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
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
        <button type="submit" class="primary">
          {goal ? t('plan.goal.save') : t('plan.goal.create')}
        </button>
        <button type="button" onClick={onCancel}>
          {t('plan.goal.cancel')}
        </button>
      </div>
    </form>
  );
}
