import { useRef, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Ymd } from '../../../core/util/date';
import type { Cycle } from '../../model/types';
import { settings } from '../../service/context';
import { alignStart, createCycle, suggestStart, updateCycle } from '../../service/cycle';
import { errorText } from '../errors';
import { InfoTip } from '../InfoTip';
import { usePlan } from '../plan-context';
import { fmtDate, SHORT } from './cycle-util';

const text = (e: Event): string => (e.target as HTMLInputElement | HTMLTextAreaElement).value;

/** Ngưỡng nhập dạng chữ: trống = theo Cài đặt (null); ngoài 0–100 hoặc không phải số = lỗi (undefined). */
function parseThreshold(s: string): number | null | undefined {
  const v = s.trim().replace(',', '.');
  if (v === '') return null;
  if (!/^\d+([.]\d+)?$/.test(v)) return undefined;
  const n = Number(v);
  return n >= 0 && n <= 100 ? n : undefined;
}

/**
 * Biểu mẫu chu kỳ. Tạo mới (không có `cycle`): hỏi ngày bắt đầu, gợi ý `suggestStart`, ngày không phải đầu tuần thì hỏi giữ hay lùi (FR-CYC-02).
 * Sửa: tên, tầm nhìn, ngưỡng; đổi ngày bắt đầu có luồng riêng ở màn chi tiết vì kéo theo việc ngày (FR-CYC-03).
 */
export function CycleForm({
  cycle,
  initialStart,
  onSaved,
  onCancel,
}: {
  cycle?: Cycle;
  initialStart?: Ymd;
  onSaved(c: Cycle): void;
  onCancel?(): void;
}) {
  const { ctx } = usePlan();
  const s = settings(ctx);
  const [name, setName] = useState(cycle?.name ?? '');
  const [start, setStart] = useState<Ymd>(() =>
    cycle ? cycle.start : (initialStart ?? suggestStart(ctx)),
  );
  const [vision, setVision] = useState(cycle?.vision ?? '');
  const [tw, setTw] = useState(cycle?.thresholdWork == null ? '' : String(cycle.thresholdWork));
  const [ts, setTs] = useState(cycle?.thresholdSelf == null ? '' : String(cycle.thresholdSelf));
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [ask, setAsk] = useState<{ date: Ymd; aligned: Ymd } | null>(null);
  const busy = useRef(false);

  const save = async (at: Ymd): Promise<void> => {
    if (busy.current) return;
    const thresholdWork = parseThreshold(tw);
    const thresholdSelf = parseThreshold(ts);
    if (thresholdWork === undefined || thresholdSelf === undefined) {
      setError({ message: t('plan.cycle.badThreshold') });
      return;
    }
    busy.current = true;
    try {
      const saved = cycle
        ? await updateCycle(ctx, cycle.id, { name, vision, thresholdWork, thresholdSelf })
        : await createCycle(ctx, { name, start: at, vision, thresholdWork, thresholdSelf });
      setError(null);
      setAsk(null);
      onSaved(saved);
    } catch (e) {
      setError(errorText(e));
      setAsk(null);
    } finally {
      busy.current = false;
    }
  };

  const submit = (e: Event): void => {
    e.preventDefault();
    if (!cycle && start) {
      const a = alignStart(start, s.firstDay);
      if (a.aligned) {
        setAsk({ date: start, aligned: a.date });
        return;
      }
    }
    void save(start);
  };

  return (
    <form class="cycle-form" onSubmit={submit}>
      <label class="field">
        {t('plan.cycle.name')}
        <input value={name} onInput={(e) => setName(text(e))} />
      </label>
      {cycle ? null : (
        <label class="field">
          {t('plan.cycle.start')}
          <input
            type="date"
            value={start}
            onInput={(e) => {
              setStart(text(e) as Ymd);
              setAsk(null);
            }}
          />
        </label>
      )}
      {cycle ? null : (
        <InfoTip title={t('plan.info.cycleStart.title')} text={t('plan.info.cycleStart.text')} />
      )}
      <label class="field">
        {t('plan.cycle.vision')}
        <textarea value={vision} onInput={(e) => setVision(text(e))} />
      </label>
      <div class="field-row">
        <label class="field">
          {t('plan.cycle.thresholdWork', { name: s.groupNames.work })}
          <input
            type="text"
            inputMode="decimal"
            value={tw}
            placeholder={t('plan.cycle.thresholdDefault', { value: s.thresholds.work })}
            onInput={(e) => setTw(text(e))}
          />
        </label>
        <label class="field">
          {t('plan.cycle.thresholdSelf', { name: s.groupNames.self })}
          <input
            type="text"
            inputMode="decimal"
            value={ts}
            placeholder={t('plan.cycle.thresholdDefault', { value: s.thresholds.self })}
            onInput={(e) => setTs(text(e))}
          />
        </label>
      </div>
      {error ? (
        <p role="alert">
          {error.message}
          {error.code ? <small> ({error.code})</small> : null}
        </p>
      ) : null}
      {ask ? (
        <div role="group" class="confirm" aria-label={t('plan.cycle.start')}>
          <p>
            {t('plan.cycle.notAligned', {
              date: fmtDate(ask.date, SHORT),
              aligned: fmtDate(ask.aligned, SHORT),
            })}
          </p>
          <div class="field-row">
            <button type="button" onClick={() => void save(ask.date)}>
              {t('plan.cycle.keepDate')}
            </button>
            <button type="button" onClick={() => void save(ask.aligned)}>
              {t('plan.cycle.alignBack')}
            </button>
          </div>
        </div>
      ) : (
        <div class="field-row">
          <button type="submit" class="big">
            {cycle ? t('plan.cycle.save') : t('plan.cycle.create')}
          </button>
          {onCancel ? (
            <button type="button" onClick={onCancel}>
              {t('plan.cycle.cancel')}
            </button>
          ) : null}
        </div>
      )}
    </form>
  );
}
