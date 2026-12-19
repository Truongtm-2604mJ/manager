/** Chữ nhìn thấy của nhãn điểm (phần aria-hidden) và câu đầy đủ cho trình đọc (phần .sr-only). */
export const chipShort = (li: HTMLElement): string =>
  [...li.querySelectorAll('[aria-hidden="true"]')].map((e) => e.textContent).join('');
export const chipDetail = (li: HTMLElement): string =>
  li.querySelector('.sr-only')?.textContent ?? '';
