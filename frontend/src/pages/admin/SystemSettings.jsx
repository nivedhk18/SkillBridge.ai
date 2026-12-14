import { Settings } from 'lucide-react';
import { PagePlaceholder } from '../../components/common/PagePlaceholder';

export function SystemSettings() {
  return (
    <PagePlaceholder
      title="System Settings"
      description="Configure global platform defaults, security policies, integrations, and operational preferences."
      icon={Settings}
      moduleCategory="Administrator Module"
      dashboardPath="/admin/dashboard"
      plannedFeatures={[
        'General, Security, Integrations, Notifications & Data tabs',
        'Platform branding, time zone, and localization defaults',
        'System-wide toggles for AI recommendations and audit logging',
      ]}
    />
  );
}
