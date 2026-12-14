import { FileText } from 'lucide-react';
import { PagePlaceholder } from '../../components/common/PagePlaceholder';

export function AuditLogs() {
  return (
    <PagePlaceholder
      title="Audit Logs"
      description="Track system activities, AI decision records, manager overrides, and configuration changes."
      icon={FileText}
      moduleCategory="Administrator Module"
      dashboardPath="/admin/dashboard"
      plannedFeatures={[
        'Date-range, action type, and actor filters',
        'Immutable audit trail for AI decisions and role updates',
        'Compliance log CSV/JSON export',
      ]}
    />
  );
}
