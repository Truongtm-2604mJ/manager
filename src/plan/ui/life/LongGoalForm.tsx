import { useRef, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Ymd } from '../../../core/util/date';
import type { Area, LongGoal, LongGoalStatus, Milestone } from '../../model/types';
import { today } from '../../service/context';
import { saveLongGoal, sortedAreas } from '../../service/life';
import { startOf } from '../../service/time-spent';
import { errorText } from '../errors';
import { parseNum, showNum } from '../parse-num';
import { usePlan } from '../plan-context';
import { ReflectFields, reflectOf } from '../Reflect';
import { Seg } from '../Seg';
import { sortedMilestones } from './Milestones';

const text = (e: Event): string =>
  (e.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;

const STATUSES = [
  ['active', 'plan.longgoal.statusActive'],
  ['achieved', 'plan.longgoal.statusAchieved'],
  ['dropped', 'plan.longgoal.statusDropped'],
] as const;

/** Thời hạn luôn chọn được, dù máy không còn mốc tương ứng: lúc lưu service tự thêm lại mốc. */
const STANDARD_YEARS = [1, 3, 5];
const DEFAULT_YEARS = 3;

type Ctx = ReturnType<typeof usePlan>['ctx'];

/** Một thời hạn để chọn. `span`: số năm, "cả đời" là vô cùng. */
interface Horizon {
  key: string;
  label: string;
  span: number;
  milestoneId?: string;
}

function horizons(ctx: Ctx): Horizon[] {
  const live: Horizon[] = sortedMilestones(ctx.store.all<Milestone>('milestones')).map((m) => ({
    key: m.id,
    label: m.name,
    span: m.years ?? Infinity,
    milestoneId: m.id,
  }));
  for (const y of STANDARD_YEARS) {
    if (live.some((h) => h.span === y)) continue;
    live.push({ key: `y${y}`, label: t('plan.life.years', { n: y }), span: y });
  }
  return live.sort((a, b) => (a.span === b.span ? 0 : a.span - b.span));
}

/** Cha hợp lệ (được khác lĩnh vực): thời hạn dài hơn hẳn, không phải chính nó hay con cháu của nó. */
function validParents(ctx: Ctx, mine: number, selfId?: string): LongGoal[] {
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
  const spanOf = (g: LongGoal): number => {
    const m = ctx.store.get<Milestone>('milestones', g.milestoneId);
    return m ? (m.years ?? Infinity) : 0;
  };
  return all.filter((l) => !banned.has(l.id) && spanOf(l) > mine);
}

/**
 * Biểu mẫu mục tiêu trung hạn (FR-LIFE-04). Chỉ tên là bắt buộc; phần Chi tiết gập khi tạo mới. Chỉ nhận id còn
 * tồn tại. Thêm mục tiêu con (`parentId`): thời hạn mặc định là thời hạn dài nhất vẫn ngắn hơn cha.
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
  const options = horizons(ctx);
  const spanAt = (id: string | undefined): number | undefined =>
    options.find((h) => h.milestoneId === id)?.span;
  const presetParent = parentId ? ctx.store.get<LongGoal>('longGoals', parentId) : undefined;
  const [name, setName] = useState(longGoal?.name ?? '');
  const [why, setWhy] = useState(longGoal?.why ?? '');
  const [horizon, setHorizon] = useState(() => {
    const cur = options.find((h) => h.milestoneId && h.milestoneId === longGoal?.milestoneId);
    if (cur) return cur.key;
    const limit = presetParent ? spanAt(presetParent.milestoneId) : undefined;
    const shorter = limit === undefined ? [] : options.filter((h) => h.span < limit);
    return (shorter.at(-1) ?? options.find((h) => h.span === DEFAULT_YEARS) ?? options[0]).key;
  });
  const [parent, setParent] = useState(() => {
    const id = longGoal?.parentId ?? presetParent?.id;
    return id && ctx.store.get<LongGoal>('longGoals', id) ? id : '';
  });
  const areas = sortedAreas(ctx);
  // Mục tiêu có lĩnh vực đã mất: để trống cho người dùng chọn, không tự đổi sang lĩnh vực đầu tiên.
  const [area, setArea] = useState(() => {
    const want = longGoal ? longGoal.areaId : (areaId ?? presetParent?.areaId);
    if (want && areas.some((a: Area) => a.id === want)) return want;
    return longGoal ? '' : (areas[0]?.id ?? '');
  });
  const [startOn, setStartOn] = useState<string>(longGoal ? startOf(longGoal) : today(ctx));
  const [due, setDue] = useState<string>(longGoal?.due ?? '');
  const [criteria, setCriteria] = useState(longGoal?.criteria ?? '');
  const [from, setFrom] = useState(showNum(longGoal?.metricFrom));
  const [now, setNow] = useState(showNum(longGoal?.metricNow));
  const [to, setTo] = useState(showNum(longGoal?.metricTo));
  const [unit, setUnit] = useState(longGoal?.unit ?? '');
  const [reflect, setReflect] = useState(() => reflectOf(longGoal));
  const [status, setStatus] = useState<LongGoalStatus>(longGoal?.status ?? 'active');
  const [parentCleared, setParentCleared] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const busy = useRef(false);

  const chosen = options.find((h) => h.key === horizon) ?? options[0];
  const parents = validParents(ctx, chosen.span, longGoal?.id);

  const changeHorizon = (key: string): void => {
    setHorizon(key);
    const span = options.find((h) => h.key === key)?.span ?? 0;
    if (parent && !validParents(ctx, span, longGoal?.id).some((l) => l.id === parent)) {
      setParent('');
      setParentCleared(true);
    }
  };

  const submit = async (e: Event): Promise<void> => {
    e.preventDefault();
    if (busy.current) return;
    const [metricFrom, metricNow, metricTo] = [from, now, to].map(parseNum);
    if (metricFrom === undefined || metricNow === undefined || metricTo === undefined) {
      setError({ message: t('plan.goal.badNumber') });
      return;
    }
    busy.current = true;
    try {
      const saved = await saveLongGoal(ctx, {
        id: longGoal?.id,
        ...(chosen.milestoneId ? { milestoneId: chosen.milestoneId } : { years: chosen.span }),
        areaId: area,
        parentId: parent || null,
        name,
        why,
        startOn: startOn as Ymd,
        due: (due || null) as Ymd | null,
        criteria,
        metricFrom,
        metricNow,
        metricTo,
        unit,
        ...reflect,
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

  const number = (label: string, value: string, set: (v: string) => void) => (
    <label class="field">
      {label}
      <input type="text" inputMode="decimal" value={value} onInput={(e) => set(text(e))} />
    </label>
  );

  return (
    <form class="goal-form" onSubmit={(e) => void submit(e)}>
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
        <textarea rows={2} value={why} onInput={(e) => setWhy(text(e))} />
      </label>
      <Seg
        label={t('plan.longgoal.horizon')}
        value={chosen.key}
        options={options.map((h) => ({ value: h.key, label: h.label }))}
        onChange={changeHorizon}
      />
      <details class="more-fields" open={!!longGoal}>
        <summary>{t('plan.reflect.more')}</summary>
        <div class="field-row">
          <label class="field">
            {t('plan.longgoal.startOn')}
            <input type="date" value={startOn} onInput={(e) => setStartOn(text(e))} />
          </label>
          <label class="field">
            {t('plan.longgoal.due')}
            <input type="date" value={due} onInput={(e) => setDue(text(e))} />
          </label>
        </div>
        <label class="field">
          {t('plan.longgoal.criteria')}
          <textarea rows={2} value={criteria} onInput={(e) => setCriteria(text(e))} />
        </label>
        <fieldset class="metric-fields">
          <legend>{t('plan.longgoal.metric')}</legend>
          <div class="field-row">
            {longGoal ? number(t('plan.longgoal.metricFrom'), from, setFrom) : null}
            {number(t('plan.longgoal.metricNow'), now, setNow)}
            {number(t('plan.longgoal.metricTo'), to, setTo)}
            <label class="field">
              {t('plan.goal.unit')}
              <input value={unit} onInput={(e) => setUnit(text(e))} />
            </label>
          </div>
        </fieldset>
        <ReflectFields value={reflect} onChange={setReflect} />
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
        {longGoal ? (
          <label class="field">
            {t('plan.longgoal.status')}
            <select value={status} onChange={(e) => setStatus(text(e) as LongGoalStatus)}>
              {STATUSES.map(([s, key]) => (
                <option key={s} value={s}>
                  {t(key)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </details>
      {error ? (
        <p role="alert">
          {error.message}
          {error.code ? <small> ({error.code})</small> : null}
        </p>
      ) : null}
      <div class="field-row">
        <button type="submit" class="big">
          {longGoal ? t('plan.longgoal.save') : t('plan.longgoal.create')}
        </button>
        <button type="button" onClick={onCancel}>
          {t('plan.longgoal.cancel')}
        </button>
      </div>
    </form>
  );
}
