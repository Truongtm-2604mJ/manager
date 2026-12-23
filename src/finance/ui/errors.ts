import { AppError } from '../../core/errors';
import { t, tryT } from '../../core/i18n/i18n';

/** Câu cho người dùng; mã lạ thì câu chung. */
export function finErrorText(e: unknown): string {
  if (e instanceof AppError) {
    const known = tryT(`errors.${e.code}`);
    if (known) return known;
  }
  return t('common.error.unknown');
}
