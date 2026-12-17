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
import { ConfirmButton, Link, NoticeView, useRun } from '../common';
import { usePlan } from '../plan-context';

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
  const guard = useRef(false);

  const titleLen = len(title);
  const bodyLen = len(body);
  const titleOver = titleLen > DIARY_TITLE_MAX;
  const bodyOver = bodyLen > DIARY_BODY_MAX;
  const blocked = trashed || titleOver || bodyOver;

  const act = async (fn: () => Promise<string | void>): Promise<void> => {
    if (guard.current) return;
    guard.current = true;
    try {
      await run(fn);
    } finally {
      guard.current = false;
    }
  };

  const save = (): Promise<void> =>
    act(async () => {
      await saveDiary(ctx, date, { title, body });
      return t('plan.diary.saved');
    });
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
      <h1>{t('plan.diary.entryOf', { date })}</h1>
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
        />
        <small>
          {bodyLen}/{DIARY_BODY_MAX}
        </small>
      </label>
      {bodyOver ? <p role="alert">{t('plan.diary.bodyTooLong', { max: DIARY_BODY_MAX })}</p> : null}
      <div class="field-row">
        <button
          type="button"
          class="primary"
          disabled={blocked || busy}
          onClick={() => void save()}
        >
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
      <Link to="/plan/diary">{t('plan.diary.back')}</Link>
    </section>
  );
}
