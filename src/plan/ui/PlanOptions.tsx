import { t } from '../../core/i18n/i18n';
import { plansByArea } from '../service/life';
import { usePlan } from './plan-context';

/** Các lựa chọn kế hoạch dài hạn trong ô chọn: chia theo mặt, trong mỗi mặt mốc ngắn trước. */
export function PlanOptions() {
  const { ctx } = usePlan();
  return (
    <>
      {plansByArea(ctx).map(({ area, plans }) => (
        <optgroup key={area?.id ?? ''} label={area?.name ?? t('plan.life.areaMissing')}>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}
