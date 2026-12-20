import { watchViewport } from '../../src/app/viewport';

const root = document.documentElement;
const wall = () => root.style.getPropertyValue('--wall-h');
const size = (w: number, h: number) => {
  Object.assign(window, { innerWidth: w, innerHeight: h });
  window.dispatchEvent(new Event('resize'));
};

test('UI-KBD-01 bàn phím mở: ảnh nền giữ chiều cao, đánh dấu để ẩn thanh dưới; đóng thì trở lại', () => {
  Object.assign(window, { innerWidth: 360, innerHeight: 740 });
  document.body.innerHTML = '<textarea></textarea>';
  const stop = watchViewport();
  expect(wall()).toBe('740px');
  document.querySelector('textarea')!.focus();
  size(360, 420);
  expect(wall()).toBe('740px');
  expect(root.hasAttribute('data-keyboard')).toBe(true);
  size(360, 740);
  expect(root.hasAttribute('data-keyboard')).toBe(false);
  // xoay máy khi còn đang ở ô nhập: lấy kích thước mới
  size(740, 340);
  expect(wall()).toBe('340px');
  expect(root.hasAttribute('data-keyboard')).toBe(false);
  // chia đôi màn hình khi không gõ: theo khung mới, không coi là bàn phím
  (document.activeElement as HTMLElement).blur();
  size(360, 740);
  size(360, 400);
  expect(wall()).toBe('400px');
  expect(root.hasAttribute('data-keyboard')).toBe(false);
  stop();
});
