export const vi = {
  app: {
    module: { plan: 'Kế hoạch', finance: 'Chi tiêu' },
    lang: { switch: 'English' },
  },
  common: { error: { unknown: 'Đã có lỗi. Hãy thử lại.' } },
} as const;

type Widen<T> = T extends string ? string : { [K in keyof T]: Widen<T[K]> };
export type Messages = Widen<typeof vi>;
