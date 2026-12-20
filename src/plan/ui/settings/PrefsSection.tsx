import { lang, setLang, t } from '../../../core/i18n/i18n';
import type { FirstDay } from '../../../core/util/date';
import type { Hm } from '../../../core/util/time';
import type { DeepPartial } from '../../store';
import { saveSettings } from '../../store';
import { COLORS, type Settings } from '../../model/settings';
import type { Group } from '../../model/types';
import { settings } from '../../service/context';
import { Seg } from '../Seg';
import { usePlan } from '../plan-context';
import { NoticeView, useRun } from '../common';
import { WallpaperField } from './WallpaperField';

const GROUPS: Group[] = ['work', 'self'];
const DAYS = [1, 2, 3, 4, 5, 6, 7] as const;
const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const SCALES = [0.9, 1, 1.15, 1.3];

/** WorkSection: lịch làm việc (FR-SET-01). */
export function WorkSection() {
  const { ctx } = usePlan();
  const s = settings(ctx);
  const { notice, run } = useRun();
  const save = (patch: DeepPartial<Settings>): Promise<void> =>
    run(async () => void (await saveSettings(ctx.store, patch)));
  const val = (e: Event): string => (e.target as HTMLInputElement | HTMLSelectElement).value;
  const setHours = (i: number, part: 'start' | 'end', v: string) => {
    const workHours = s.workHours.map((w, j) => (j === i ? { ...w, [part]: v as Hm } : w));
    return save({ workHours });
  };

  return (
    <section class="card" aria-labelledby="set-work">
      <h2 id="set-work">{t('plan.settings.prefs.workTitle')}</h2>

      <fieldset>
        <legend>{t('plan.settings.prefs.workDays')}</legend>
        {DAYS.map((d) => (
          <label key={d} class="check-row">
            <input
              type="checkbox"
              checked={s.workDays.includes(d)}
              onChange={(e) => {
                const on = (e.target as HTMLInputElement).checked;
                const workDays = DAYS.filter((x) => (x === d ? on : s.workDays.includes(x)));
                void save({ workDays: [...workDays] });
              }}
            />
            {t(`plan.settings.days.${DAY_KEYS[d - 1]}`)}
          </label>
        ))}
      </fieldset>

      <fieldset>
        <legend>{t('plan.settings.prefs.workHours')}</legend>
        {s.workHours.map((w, i) => (
          <div class="field-row" key={i}>
            <label class="field">
              {t('plan.settings.prefs.rangeStart', { n: i + 1 })}
              <input
                type="time"
                value={w.start}
                onChange={(e) => void setHours(i, 'start', val(e))}
              />
            </label>
            <label class="field">
              {t('plan.settings.prefs.rangeEnd', { n: i + 1 })}
              <input type="time" value={w.end} onChange={(e) => void setHours(i, 'end', val(e))} />
            </label>
            <button
              type="button"
              onClick={() => void save({ workHours: s.workHours.filter((_, j) => j !== i) })}
            >
              {t('plan.settings.prefs.removeRange', { n: i + 1 })}
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            void save({
              workHours: [...s.workHours, { start: '08:00' as Hm, end: '12:00' as Hm }],
            })
          }
        >
          {t('plan.settings.prefs.addRange')}
        </button>
      </fieldset>

      <label class="field">
        {t('plan.settings.prefs.freeFrom')}
        <input
          type="time"
          value={s.freeFrom}
          onChange={(e) => void save({ freeFrom: val(e) as Hm })}
        />
      </label>
      <label class="field">
        {t('plan.settings.prefs.firstDay')}
        <select
          value={String(s.firstDay)}
          onChange={(e) => void save({ firstDay: Number(val(e)) as FirstDay })}
        >
          {DAYS.map((d) => (
            <option key={d} value={d}>
              {t(`plan.settings.days.${DAY_KEYS[d - 1]}`)}
            </option>
          ))}
        </select>
      </label>
      <label class="field">
        {t('plan.settings.prefs.slot')}
        <select
          value={String(s.slotMinutes)}
          onChange={(e) => void save({ slotMinutes: Number(val(e)) as 15 | 30 | 60 })}
        >
          {[15, 30, 60].map((m) => (
            <option key={m} value={m}>
              {t('plan.settings.prefs.minutes', { n: m })}
            </option>
          ))}
        </select>
      </label>

      <NoticeView notice={notice} />
    </section>
  );
}

/** GroupsSection: tên nhóm và ngưỡng (FR-SET-02). */
export function GroupsSection() {
  const { ctx } = usePlan();
  const s = settings(ctx);
  const { notice, run } = useRun();
  const save = (patch: DeepPartial<Settings>): Promise<void> =>
    run(async () => void (await saveSettings(ctx.store, patch)));
  const val = (e: Event): string => (e.target as HTMLInputElement | HTMLSelectElement).value;

  return (
    <section class="card" aria-labelledby="set-groups">
      <h2 id="set-groups">{t('plan.settings.prefs.groupsTitle')}</h2>

      {GROUPS.map((g) => (
        <label class="field" key={`name-${g}-${s.groupNames[g]}`}>
          {t('plan.settings.prefs.groupName', { group: t(`plan.settings.groups.${g}`) })}
          <input
            type="text"
            defaultValue={s.groupNames[g]}
            onChange={(e) => void save({ groupNames: { [g]: val(e) } })}
          />
        </label>
      ))}
      {GROUPS.map((g) => (
        <label class="field" key={`thr-${g}-${s.thresholds[g]}`}>
          {t('plan.settings.prefs.threshold', { name: s.groupNames[g] })}
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={100}
            defaultValue={s.thresholds[g]}
            onChange={(e) => void save({ thresholds: { [g]: Number(val(e)) } })}
          />
        </label>
      ))}

      <NoticeView notice={notice} />
    </section>
  );
}

/** LookSection: ngôn ngữ, chủ đề, cỡ chữ (FR-SET-04, FR-SET-05). */
export function LookSection() {
  const { ctx } = usePlan();
  const s = settings(ctx);
  const { notice, run } = useRun();
  const save = (patch: DeepPartial<Settings>): Promise<void> =>
    run(async () => void (await saveSettings(ctx.store, patch)));
  const val = (e: Event): string => (e.target as HTMLInputElement | HTMLSelectElement).value;

  return (
    <section class="card" aria-labelledby="set-look">
      <h2 id="set-look">{t('plan.settings.prefs.lookTitle')}</h2>

      <Seg
        label={t('plan.settings.prefs.language')}
        value={lang.value}
        options={[
          { value: 'vi', label: 'Tiếng Việt' },
          { value: 'en', label: 'English' },
        ]}
        onChange={setLang}
      />
      <label class="field">
        {t('plan.settings.prefs.theme')}
        <select value={s.theme} onChange={(e) => void save({ theme: val(e) as Settings['theme'] })}>
          {(['system', 'light', 'dark'] as const).map((v) => (
            <option key={v} value={v}>
              {t(`plan.settings.theme.${v}`)}
            </option>
          ))}
        </select>
      </label>
      <fieldset class="swatches">
        <legend>{t('plan.settings.prefs.color')}</legend>
        {COLORS.map((c) => (
          <label key={c} class={`swatch${s.color === c ? ' on' : ''}`} data-color={c}>
            <input
              type="radio"
              name="color"
              class="sr-only"
              checked={s.color === c}
              onChange={() => void save({ color: c })}
            />
            <span class="swatch-dot" aria-hidden="true">
              {s.color === c ? '✓' : ''}
            </span>
            {t(`plan.settings.color.${c}`)}
          </label>
        ))}
      </fieldset>
      <WallpaperField />
      <label class="field">
        {t('plan.settings.prefs.fontScale')}
        <select
          value={String(s.fontScale)}
          onChange={(e) => void save({ fontScale: Number(val(e)) })}
        >
          {SCALES.map((v) => (
            <option key={v} value={v}>
              {Math.round(v * 100)}%
            </option>
          ))}
        </select>
      </label>
      <NoticeView notice={notice} />
    </section>
  );
}
