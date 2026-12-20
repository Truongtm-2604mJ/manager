import { useState } from 'preact/hooks';
import { t, tryT } from '../../../core/i18n/i18n';
import type { Area } from '../../model/types';
import { saveArea, sortedAreas } from '../../service/life';
import { NoticeView, useRun } from '../common';
import { usePlan } from '../plan-context';

/**
 * Khát vọng của một lĩnh vực: lưu khi rời ô, và chỉ gửi khát vọng (không gửi tên) để không ghi đè tên vừa đến từ
 * đồng bộ. Chưa gõ thì ô theo kho; gõ rồi mà không đổi gì so với kho thì không ghi.
 */
function Aspiration({ area }: { area: Area }) {
  const { ctx } = usePlan();
  const { notice, run } = useRun();
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (): void => {
    if (draft === null) return;
    if (draft === area.vision) {
      setDraft(null);
      return;
    }
    void run(async () => {
      await saveArea(ctx, { id: area.id, vision: draft });
      setDraft(null);
    });
  };
  return (
    <li>
      <label class="aspiration">
        <span class="aspiration-name">{area.name}</span>
        <textarea
          rows={1}
          aria-label={t('plan.life.visionOf', { name: area.name })}
          placeholder={tryT(`plan.life.hint.${area.id}`) ?? t('plan.life.noVision')}
          value={draft ?? area.vision}
          onInput={(e) => setDraft((e.target as HTMLTextAreaElement).value)}
          onBlur={commit}
        />
      </label>
      <NoticeView notice={notice} />
    </li>
  );
}

/** Khát vọng dài hạn: một khung, mỗi lĩnh vực một dòng, viết ngay tại chỗ (FR-LIFE-01). */
export function Aspirations() {
  const { ctx } = usePlan();
  return (
    <section class="card" aria-labelledby="life-aspirations">
      <h2 id="life-aspirations">{t('plan.life.aspirations')}</h2>
      <ul class="plain aspirations">
        {sortedAreas(ctx).map((a) => (
          <Aspiration key={a.id} area={a} />
        ))}
      </ul>
    </section>
  );
}
