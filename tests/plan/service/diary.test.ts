import type { DiaryEntry } from '../../../src/plan/model/types';
import { TRASH_DAYS } from '../../../src/core/storage/record-store';
import {
  deleteDiary,
  diaryByMonth,
  restoreDiary,
  saveDiary,
  searchDiary,
} from '../../../src/plan/service/diary';
import { code, setup } from './helpers5';

describe('diary', () => {
  it('FR-DIARY-01 vượt giới hạn báo lỗi, không cắt', async () => {
    const { ctx, store } = await setup();
    const e1 = await code(saveDiary(ctx, '2026-01-01', { title: 'x'.repeat(121), body: '' }));
    expect(e1.code).toBe('plan.diary.too_long');
    expect(e1.data).toEqual({ field: 'title', max: 120 });
    const e2 = await code(saveDiary(ctx, '2026-01-01', { title: 't', body: 'x'.repeat(10001) }));
    expect(e2.data).toEqual({ field: 'body', max: 10000 });
    expect(store.all('diary')).toHaveLength(0);
    // ngày quá khứ được phép; một mục mỗi ngày; bỏ trống giữ nguyên
    await saveDiary(ctx, '2020-02-02', { title: 'a', body: 'b' });
    await saveDiary(ctx, '2020-02-02', { body: 'c' });
    expect(store.all('diary')).toHaveLength(1);
    expect(store.get<DiaryEntry>('diary', '2020-02-02')).toMatchObject({
      title: 'a',
      body: 'c',
    });
  });

  it('FR-DIARY-01 giới hạn tính theo NFC và lưu dạng NFC', async () => {
    const { ctx, store } = await setup();
    const nfd = 'ệ'.normalize('NFD').repeat(100);
    expect(nfd.length).toBeGreaterThan(120);
    await saveDiary(ctx, '2026-01-01', { title: nfd, body: '' });
    expect(store.get<DiaryEntry>('diary', '2026-01-01')?.title).toBe('ệ'.repeat(100));
  });

  it('FR-DIARY-02 tìm không phân biệt hoa thường và dấu', async () => {
    const { ctx } = await setup();
    await saveDiary(ctx, '2026-01-01', { title: 'Đường về', body: 'Nắng ĐẸP' });
    await saveDiary(ctx, '2026-02-01', { title: 'khác', body: 'mưa' });
    expect(searchDiary(ctx, 'duong').map((e) => e.date)).toEqual(['2026-01-01']);
    expect(searchDiary(ctx, 'NANG dep').map((e) => e.date)).toEqual(['2026-01-01']);
    expect(searchDiary(ctx, 'nắng đẹp').map((e) => e.date)).toEqual(['2026-01-01']);
    expect(searchDiary(ctx, '')).toEqual([]);
    expect(diaryByMonth(ctx, '2026-02').map((e) => e.date)).toEqual(['2026-02-01']);
  });

  it('FR-DIARY-03 thùng rác 30 ngày', async () => {
    const t0 = new Date(2026, 0, 5, 10, 0);
    let now = t0;
    const { ctx, store } = await setup(() => now);
    await saveDiary(ctx, '2026-01-01', { title: 'a', body: 'b' });
    await deleteDiary(ctx, '2026-01-01');
    expect(searchDiary(ctx, 'a')).toEqual([]);
    expect(diaryByMonth(ctx, '2026-01')).toEqual([]);
    await restoreDiary(ctx, '2026-01-01');
    expect(diaryByMonth(ctx, '2026-01')).toHaveLength(1);
    await deleteDiary(ctx, '2026-01-01');
    now = new Date(t0.getTime() + (TRASH_DAYS + 1) * 86400000);
    await store.purgeTrash();
    expect(store.get('diary', '2026-01-01', { includeTrashed: true })).toBeUndefined();
  });
});
