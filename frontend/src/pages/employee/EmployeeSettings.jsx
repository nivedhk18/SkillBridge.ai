import { Settings } from 'lucide-react';
import { PagePlaceholder } from '../../components/common/PagePlaceholder';

export function EmployeeSettings() {
  return (
    <PagePlaceholder
      title="Settings"
      description="Manage your account preferences, task notifications, appearance, and security settings."
      icon={Settings}
      moduleCategory="Employee Module"
      dashboardPath="/employee/dashboard"
      plannedFeatures={[
        'Account profile and password preferences',
        'Task & training notification controls',
        'Workspace appearance and privacy settings',
      ]}
    />
  );
}
