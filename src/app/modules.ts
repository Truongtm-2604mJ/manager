import type { MessageKey } from '../core/i18n/i18n';

export type ModuleId = 'plan' | 'finance';

export const MODULES: readonly { id: ModuleId; labelKey: MessageKey; icon: string }[] = [
  { id: 'plan', labelKey: 'app.module.plan', icon: '🎯' },
  { id: 'finance', labelKey: 'app.module.finance', icon: '💰' },
];
