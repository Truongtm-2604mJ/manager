import { memoryAdapter } from '../../../src/core/storage/memory';
import { exportBackup } from '../../../src/core/backup/backup';
import { DEFAULT_SETTINGS } from '../../../src/plan/model/settings';
import {
  getSettings,
  openPlanStore,
  PLAN_BACKUP,
  PLAN_DB_STORES,
  saveSettings,
} from '../../../src/plan/store';

const open = () => openPlanStore(memoryAdapter(PLAN_DB_STORES));

describe('settings', () => {
  it('FR-SET-01 cài đặt mặc định đúng giá trị', async () => {
    const s = getSettings(await open());
    expect(s.firstDay).toBe(1);
    expect(s.workDays).toEqual([1, 2, 3, 4, 5]);
    expect(s.workHours).toEqual([
      { start: '08:00', end: '12:00' },
      { start: '13:30', end: '17:30' },
    ]);
    expect(s.freeFrom).toBe('19:00');
    expect(s.slotMinutes).toBe(30);
    expect(s.groupNames).toEqual({ work: 'Work', self: 'Personal' });
    expect(s.thresholds).toEqual({ work: 85, self: 85 });
    expect([s.lang, s.theme, s.fontScale]).toEqual(['vi', 'system', 1]);
    expect(s.reminders).toEqual({
      leadMinutes: 10,
      planTomorrow: { on: true, at: '21:00' },
      dayReview: { on: true, at: '21:30' },
      weekReview: { on: true, day: 7, at: '20:00' },
      cycleReview: { on: true, at: '20:00' },
      groups: { work: true, self: true },
      wake: false,
    });
    expect(s).toEqual(DEFAULT_SETTINGS);
  });

  it('FR-SET-02 mặc định Work / Personal, tên đã đặt giữ nguyên', async () => {
    const store = await open();
    expect(getSettings(store).groupNames).toEqual({ work: 'Work', self: 'Personal' });
    await saveSettings(store, { groupNames: { work: 'Việc nhà nước', self: 'Riêng' } });
    expect(getSettings(store).groupNames).toEqual({ work: 'Việc nhà nước', self: 'Riêng' });
    await saveSettings(store, { thresholds: { work: 70 } });
    expect(getSettings(store).groupNames).toEqual({ work: 'Việc nhà nước', self: 'Riêng' });
  });

  it('FR-SET-02 tên nhóm mặc định là Work / Personal ở cả tiếng Việt và tiếng Anh', async () => {
    for (const lang of ['vi', 'en'] as const) {
      const store = await open();
      await saveSettings(store, { lang });
      expect(getSettings(store).groupNames, lang).toEqual({ work: 'Work', self: 'Personal' });
    }
  });

  it('FR-SET-03 sửa một phần giữ phần còn lại', async () => {
    const store = await open();
    const s = await saveSettings(store, {
      thresholds: { work: 70 },
      reminders: { leadMinutes: 5 },
    });
    expect(s.thresholds).toEqual({ work: 70, self: 85 });
    expect(s.reminders.leadMinutes).toBe(5);
    expect(s.reminders.dayReview).toEqual({ on: true, at: '21:30' });
    expect(getSettings(store)).toEqual(s);
    expect(store.all('settings')).toHaveLength(1);
  });

  it('FR-SET-01 giá trị sai bị từ chối', async () => {
    const store = await open();
    const codes = async (p: Parameters<typeof saveSettings>[1]) =>
      saveSettings(store, p).catch((e: { code: string }) => e.code);
    expect(await codes({ thresholds: { work: 101 } })).toBe('plan.settings.invalid');
    expect(await codes({ slotMinutes: 20 as never })).toBe('plan.settings.invalid');
    expect(await codes({ workHours: [{ start: '09:00', end: '08:00' }] })).toBe(
      'plan.settings.invalid',
    );
    expect(await codes({ reminders: { leadMinutes: 7 } })).toBe('plan.settings.invalid');
    expect(getSettings(store)).toEqual(DEFAULT_SETTINGS);
  });

  it('DAT-05 openPlanStore có store settings, bản sao lưu gồm settings', async () => {
    const store = await open();
    await saveSettings(store, { fontScale: 1.25 });
    expect(PLAN_BACKUP.format).toBe('manager-plan');
    expect(PLAN_BACKUP.app).toBe('plan');
    expect(PLAN_BACKUP.stores).toContain('settings');
    expect(store.snapshot().stores.settings).toHaveLength(1);
    expect(exportBackup(store, { format: PLAN_BACKUP.format, app: PLAN_BACKUP.app })).toContain(
      '"settings"',
    );
  });
});
