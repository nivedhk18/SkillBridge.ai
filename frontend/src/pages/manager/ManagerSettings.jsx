import { Settings } from 'lucide-react';
import { PagePlaceholder } from '../../components/common/PagePlaceholder';

export function ManagerSettings() {
  return (
    <PagePlaceholder
      title="Settings"
      description="Configure manager notification preferences, approval thresholds, and team workspace defaults."
      icon={Settings}
      moduleCategory="Manager Module"
      dashboardPath="/manager/dashboard"
      plannedFeatures={[
        'Overload alert threshold configuration',
        'Allocation approval notification preferences',
        'Team calendar and capacity defaults',
      ]}
    />
  );
}
