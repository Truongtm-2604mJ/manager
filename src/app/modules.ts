export type ModuleId = 'plan' | 'finance';

export const MODULES: readonly { id: ModuleId; label: string }[] = [
  { id: 'plan', label: 'Kế hoạch' },
  { id: 'finance', label: 'Chi tiêu' },
];
