import { t } from '../../core/i18n/i18n';
import { DataSection } from './settings/DataSection';
import { GroupsSection, LookSection, WorkSection } from './settings/PrefsSection';
import { RemindersSection } from './settings/RemindersSection';
import { SampleSection } from './settings/SampleSection';
import { SheetSection } from './settings/SheetSection';

export function SettingsScreen() {
  return (
    <div class="settings">
      <h1>{t('plan.nav.settings')}</h1>
      <SheetSection />
      <DataSection />
      <WorkSection />
      <GroupsSection />
      <LookSection />
      <RemindersSection />
      <SampleSection />
    </div>
  );
}
