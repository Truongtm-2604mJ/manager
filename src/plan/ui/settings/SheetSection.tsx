import { t } from '../../../core/i18n/i18n';
import { SheetSection as CoreSheetSection } from '../../../core/ui/SheetSection';
import { usePlan } from '../plan-context';

/** Bảng tính Kế hoạch. */
export function SheetSection() {
  const { runner } = usePlan();
  return <CoreSheetSection runner={runner} title={t('sync.sheet.title')} file="dist-gas/Plan.gs" />;
}
