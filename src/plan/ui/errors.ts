import { AppError } from '../../core/errors';
import { t, tryT } from '../../core/i18n/i18n';

/** Câu cho người dùng; mã lạ thì câu chung kèm mã (hiện chữ nhỏ). */
export function errorText(e: unknown): { message: string; code?: string } {
  if (e instanceof AppError) {
    const known = tryT(`errors.${e.code}`);
    if (known) return { message: known };
    return { message: t('common.error.unknown'), code: e.code };
  }
  return { message: t('common.error.unknown') };
}
