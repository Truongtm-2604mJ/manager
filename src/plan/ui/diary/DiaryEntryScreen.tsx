import { useRef, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Ymd } from '../../../core/util/date';
import type { DiaryEntry } from '../../model/types';
import {
  DIARY_BODY_MAX,
  DIARY_TITLE_MAX,
  deleteDiary,
  restoreDiary,
  saveDiary,
} from '../../service/diary';
import { ConfirmButton, NoticeView, useRun } from '../common';
import { usePlan } from '../plan-context';
import { BackBar } from '../BackBar';

/** Độ dài theo cùng thước với dịch vụ (NFC), để bộ đếm và lúc lưu không lệch nhau. */
const len = (s: string): number => s.normalize('NFC').length;

/**
 * Một mục nhật ký (FR-DIARY-01, FR-DIARY-03). Ngày tương lai được phép viết (dịch vụ không cấm).
 * Ngày đang có mục trong thùng rác: không cho viết, bắt khôi phục trước (dịch vụ trả `record.trashed`).
 */
export function DiaryEntryScreen({ date }: { date: Ymd }) {
  const { ctx } = usePlan();
  const rec = ctx.store.get<DiaryEntry>('diary', date, { includeTrashed: true });
  const trashed = Boolean(rec?.deletedAt);
  const [title, setTitle] = useState(rec?.title ?? '');
  const [body, setBody] = useState(rec?.body ?? '');
  const [justDeleted, setJustDeleted] = useState(false);
  const { notice, busy, run, setNotice } = useRun();
  const chain = useRef<Promise<void>>(Promise.resolve());

  const titleLen = len(title);
  const bodyLen = len(body);
  const titleOver = titleLen > DIARY_TITLE_MAX;
  const bodyOver = bodyLen > DIARY_BODY_MAX;
  const blocked = trashed || titleOver || bodyOver;

  // Thao tác nối đuôi nhau: lưu khi rời ô không được nuốt cú bấm Lưu ngay sau nó.
  const act = (fn: () => Promise<string | void>): Promise<void> => {
    chain.current = chain.current.then(() => run(fn));
    return chain.current;
  };

  const save = (): Promise<void> =>
    act(async () => {
      await saveDiary(ctx, date, { title, body });
      return t('plan.diary.saved');
    });
  const saveOnBlur = (): void => {
    if (trashed || titleOver || bodyOver) return;
    if (title === (rec?.title ?? '') && body === (rec?.body ?? '')) return;
    void act(async () => {
      await saveDiary(ctx, date, { title, body });
    });
  };
  const remove = (): Promise<void> =>
    act(async () => {
      await deleteDiary(ctx, date);
      setJustDeleted(true);
      return t('plan.diary.deleted', { date });
    });
  const restore = (): Promise<void> =>
    act(async () => {
      await restoreDiary(ctx, date);
      setJustDeleted(false);
      const back = ctx.store.get<DiaryEntry>('diary', date);
      setTitle(back?.title ?? '');
      setBody(back?.body ?? '');
      setNotice(null);
    });

  return (
    <section class="diary-entry">
      <BackBar title={t('plan.diary.entryOf', { date })} parent="/plan/diary" />
      <section class="card">
        <NoticeView notice={notice} />
        {trashed ? (
          <div>
            {justDeleted ? null : <p role="status">{t('plan.diary.inTrash')}</p>}
            <button type="button" disabled={busy} onClick={() => void restore()}>
              {justDeleted ? t('plan.diary.undo') : t('plan.diary.restore')}
            </button>
          </div>
        ) : null}
        <label class="field">
          {t('plan.diary.titleLabel')}
          <input
            type="text"
            value={title}
            disabled={trashed}
            onInput={(e) => setTitle((e.target as HTMLInputElement).value)}
            onBlur={saveOnBlur}
          />
          <small>
            {titleLen}/{DIARY_TITLE_MAX}
          </small>
        </label>
        {titleOver ? (
          <p role="alert">{t('plan.diary.titleTooLong', { max: DIARY_TITLE_MAX })}</p>
        ) : null}
        <label class="field">
          {t('plan.diary.bodyLabel')}
          <textarea
            rows={10}
            value={body}
            disabled={trashed}
            onInput={(e) => setBody((e.target as HTMLTextAreaElement).value)}
            onBlur={saveOnBlur}
          />
          <small>
            {bodyLen}/{DIARY_BODY_MAX}
          </small>
        </label>
        {bodyOver ? (
          <p role="alert">{t('plan.diary.bodyTooLong', { max: DIARY_BODY_MAX })}</p>
        ) : null}
        <div class="field-row">
          <button type="button" class="big" disabled={blocked} onClick={() => void save()}>
            {t('plan.diary.save')}
          </button>
          {rec && !trashed ? (
            <ConfirmButton
              label={t('plan.diary.delete')}
              confirmLabel={t('plan.diary.deleteConfirm')}
              disabled={busy}
              onConfirm={() => void remove()}
            />
          ) : null}
        </div>
      </section>
    </section>
  );
}
