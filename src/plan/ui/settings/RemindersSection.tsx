import { useEffect, useState } from 'preact/hooks';
import { lang, t, type MessageKey } from '../../../core/i18n/i18n';
import type { NotifyStatus } from '../../../core/notify/types';
import type { Hm } from '../../../core/util/time';
import type { DeepPartial } from '../../store';
import { saveSettings } from '../../store';
import type { Settings } from '../../model/settings';
import type { Group } from '../../model/types';
import { settings } from '../../service/context';
import { LEAD_CHOICES } from '../../service/reminders';
import { usePlan } from '../plan-context';
import { NoticeView, useRun } from '../common';

const GROUPS: Group[] = ['work', 'self'];
const DAYS = [1, 2, 3, 4, 5, 6, 7] as const;
const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const CADENCE = ['planTomorrow', 'dayReview', 'weekReview', 'cycleReview'] as const;

const NEXT_FMT: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  day: 'numeric',
  month: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
};

const leadLabel = (m: number): string =>
  m === 0
    ? t('plan.settings.reminders.leadZero')
    : m >= 60
      ? t('plan.settings.reminders.leadHour', { n: m / 60 })
      : t('plan.settings.reminders.leadMin', { n: m });

/** Nhắc việc: báo trước, nhóm, nhịp, sáng màn hình, kiểm tra (FR-NOTI-02..04, 06, 07). */
export function RemindersSection() {
  const { ctx, reminders } = usePlan();
  const s = settings(ctx);
  const r = s.reminders;
  const notifier = reminders.notifier;
  const { notice, run } = useRun();
  const [state, setState] = useState<NotifyStatus | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const info = reminders.status.value;
  const support = notifier.support();

  const reload = async (): Promise<void> => {
    try {
      setState(await notifier.status());
    } catch {
      setState(null);
    }
  };
  useEffect(() => {
    void reload();
  }, []);

  const save = (patch: DeepPartial<Settings>): Promise<void> =>
    run(async () => void (await saveSettings(ctx.store, patch)));
  const val = (e: Event): string => (e.target as HTMLInputElement | HTMLSelectElement).value;
  const checked = (e: Event): boolean => (e.target as HTMLInputElement).checked;

  const key = (k: string): MessageKey => `plan.settings.reminders.${k}` as MessageKey;

  /** Quyền được cấp sau khi đã hết giờ chờ: nạp lại trạng thái và hẹn lại. */
  const onLate = (granted: boolean): void => {
    setProblem(null);
    void reload().then(() => (granted ? reminders.refresh() : undefined));
  };

  const request = (): Promise<void> =>
    run(async () => {
      setProblem(null);
      const ok = await notifier.request(onLate);
      await reload();
      if (ok === 'timeout') setProblem(t('plan.settings.reminders.noReply'));
      else if (ok) await reminders.refresh();
      else setProblem(t('plan.settings.reminders.blocked'));
    });

  const sendTest = (): Promise<string | void> =>
    run(async () => {
      setProblem(null);
      if (support === 'none') {
        setProblem(t('plan.settings.reminders.unsupported'));
        return;
      }
      let st = await notifier.status();
      if (st.permission === 'prompt') {
        if ((await notifier.request(onLate)) === 'timeout') {
          setState(await notifier.status());
          setProblem(t('plan.settings.reminders.noReply'));
          return;
        }
        st = await notifier.status();
        if (st.permission === 'granted') await reminders.refresh();
      }
      setState(st);
      if (st.permission !== 'granted') {
        setProblem(t('plan.settings.reminders.blocked'));
        return;
      }
      try {
        await notifier.test(
          t('plan.settings.reminders.testTitle'),
          t('plan.settings.reminders.testBody'),
        );
      } catch {
        setProblem(t('plan.settings.reminders.failed'));
        return;
      }
      await reminders.refresh();
      return t('plan.settings.reminders.testSent');
    });

  const permission = state?.permission;
  const exactDenied = state?.exact === 'denied';

  return (
    <section class="card" aria-labelledby="set-reminders">
      <h2 id="set-reminders">{t('plan.settings.reminders.title')}</h2>

      <label class="field">
        {t('plan.settings.reminders.lead')}
        <select
          value={String(r.leadMinutes)}
          onChange={(e) => void save({ reminders: { leadMinutes: Number(val(e)) } })}
        >
          {LEAD_CHOICES.map((m) => (
            <option key={m} value={m}>
              {leadLabel(m)}
            </option>
          ))}
        </select>
      </label>

      <fieldset>
        <legend>{t('plan.settings.reminders.groupsLegend')}</legend>
        {GROUPS.map((g) => (
          <label key={g} class="check-row">
            <input
              type="checkbox"
              role="switch"
              checked={r.groups[g]}
              onChange={(e) => void save({ reminders: { groups: { [g]: checked(e) } } })}
            />
            {t('plan.settings.reminders.groupOn', { name: s.groupNames[g] })}
          </label>
        ))}
      </fieldset>

      <fieldset>
        <legend>{t('plan.settings.reminders.cadenceLegend')}</legend>
        {CADENCE.map((c) => {
          const name = t(key(c));
          return (
            <div class="cadence" key={c}>
              <label class="check-row">
                <input
                  type="checkbox"
                  role="switch"
                  checked={r[c].on}
                  onChange={(e) => void save({ reminders: { [c]: { on: checked(e) } } })}
                />
                {name}
              </label>
              <label class="field cadence-time">
                <span aria-hidden="true">{t('plan.settings.reminders.time')}</span>
                <input
                  type="time"
                  aria-label={t('plan.settings.reminders.timeOf', { name })}
                  value={r[c].at}
                  onChange={(e) => {
                    const v = val(e);
                    if (v) void save({ reminders: { [c]: { at: v as Hm } } });
                  }}
                />
              </label>
              {c === 'weekReview' ? (
                <label class="field">
                  {t('plan.settings.reminders.weekDay')}
                  <select
                    value={String(r.weekReview.day)}
                    onChange={(e) =>
                      void save({ reminders: { weekReview: { day: Number(val(e)) } } })
                    }
                  >
                    {DAYS.map((d) => (
                      <option key={d} value={d}>
                        {t(`plan.settings.days.${DAY_KEYS[d - 1]}`)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>
          );
        })}
      </fieldset>

      <label class="check-row">
        <input
          type="checkbox"
          role="switch"
          checked={r.wake}
          aria-describedby="set-wake-help"
          onChange={(e) => void save({ reminders: { wake: checked(e) } })}
        />
        {t('plan.settings.reminders.wake')}
      </label>
      <p id="set-wake-help">{t('plan.settings.reminders.wakeHelp')}</p>

      <fieldset>
        <legend>{t('plan.settings.reminders.check')}</legend>
        <p>{t(`plan.settings.reminders.support.${support}` as MessageKey)}</p>
        {support !== 'none' && permission ? (
          <p>{t(`plan.settings.reminders.permission.${permission}` as MessageKey)}</p>
        ) : null}
        {support !== 'none' && state?.exact ? (
          <p>{t(`plan.settings.reminders.exact.${state.exact}` as MessageKey)}</p>
        ) : null}
        {permission === 'prompt' && support !== 'none' ? (
          <button type="button" onClick={() => void request()}>
            {t('plan.settings.reminders.request')}
          </button>
        ) : null}
        <button type="button" onClick={() => void sendTest()}>
          {t('plan.settings.reminders.test')}
        </button>
        {permission === 'denied' && support !== 'none' && !problem ? (
          <p role="status">{t('plan.settings.reminders.blocked')}</p>
        ) : null}
        {exactDenied ? (
          <>
            <p>{t('plan.settings.reminders.exactBlocked')}</p>
            {notifier.openExactAlarmSettings ? (
              <button
                type="button"
                onClick={() =>
                  void run(async () => {
                    await notifier.openExactAlarmSettings!();
                    await reload();
                    await reminders.refresh();
                  })
                }
              >
                {t('plan.settings.reminders.openExact')}
              </button>
            ) : null}
          </>
        ) : null}
        {problem ? <p role="alert">{problem}</p> : null}
        <NoticeView notice={notice} />
        {info.error ? <p role="alert">{t('plan.settings.reminders.scheduleFailed')}</p> : null}
        <p role="status">
          {info.next
            ? t('plan.settings.reminders.scheduled', {
                count: info.scheduled,
                next: info.next.toLocaleString(lang.value, NEXT_FMT),
              })
            : t('plan.settings.reminders.scheduledNone', { count: info.scheduled })}
        </p>
      </fieldset>
    </section>
  );
}
