import { t } from '../../../core/i18n/i18n';
import { NoticeView, useRun } from '../common';
import { usePlan } from '../plan-context';
import { DIM } from '../wallpaper';

/** Ảnh nền từ máy: chọn, xem trước, chỉnh độ phủ, bỏ ảnh (FR-SET-05). */
export function WallpaperField() {
  const { wallpaper } = usePlan();
  const { image, dim } = wallpaper.state.value;
  const { notice, busy, run } = useRun();
  const num = (e: Event): number => Number((e.target as HTMLInputElement).value);
  const pick = (e: Event): void => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void run(() => wallpaper.setImage(file));
  };

  return (
    <fieldset class="wall-field">
      <legend>{t('plan.settings.wallpaper.title')}</legend>
      {image ? <div class="wall-preview" style={{ backgroundImage: `url("${image}")` }} /> : null}
      <label class="file-pick">
        {t(image ? 'plan.settings.wallpaper.change' : 'plan.settings.wallpaper.pick')}
        <input type="file" accept="image/*" disabled={busy} onChange={pick} />
      </label>
      {image ? (
        <>
          <label class="field">
            {t('plan.settings.wallpaper.dim', { n: dim })}
            <input
              type="range"
              min={DIM.min}
              max={DIM.max}
              step={DIM.step}
              value={dim}
              onInput={(e) => void wallpaper.setDim(num(e), false)}
              onChange={(e) => void run(() => wallpaper.setDim(num(e)))}
            />
          </label>
          <p class="muted">{t('plan.settings.wallpaper.dimHint')}</p>
          <button type="button" disabled={busy} onClick={() => void run(() => wallpaper.clear())}>
            {t('plan.settings.wallpaper.remove')}
          </button>
        </>
      ) : null}
      <p class="muted">{t('plan.settings.wallpaper.local')}</p>
      <NoticeView notice={notice} />
    </fieldset>
  );
}
