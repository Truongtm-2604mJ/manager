import { signal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import { todayYmd, type Ymd } from '../../core/util/date';

const CHECK_MS = 30_000;

/** Ngày hôm nay (giờ địa phương), kiểm tra lại mỗi 30 giây và khi tab hiện lại; đọc tín hiệu nên tự vẽ lại. */
export function useToday(now: () => Date = () => new Date()): Ymd {
  const state = useMemo(() => signal({ ymd: todayYmd(now()), tick: 0 }), []);
  useEffect(() => {
    const check = (): void => {
      state.value = { ymd: todayYmd(now()), tick: state.value.tick + 1 };
    };
    check();
    const timer = setInterval(check, CHECK_MS);
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      // Preact chạy dọn hiệu ứng trễ bằng hẹn giờ; trong test, nó có thể đến sau khi jsdom đã đóng.
      if (typeof document !== 'undefined')
        document.removeEventListener('visibilitychange', onVisible);
    };
  }, [state, now]);
  return state.value.ymd;
}
