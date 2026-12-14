import { LineChart } from 'lucide-react';
import { PagePlaceholder } from '../../components/common/PagePlaceholder';

export function AdminAnalytics() {
  return (
    <PagePlaceholder
      title="Analytics"
      description="Evaluate platform-wide performance, user adoption trends, and AI recommendation effectiveness."
      icon={LineChart}
      moduleCategory="Administrator Module"
      dashboardPath="/admin/dashboard"
      plannedFeatures={[
        'Organization task completion and matching score KPIs',
        'User activity trend and skill demand vs. supply charts',
        'AI recommendation acceptance and override analytics',
      ]}
    />
  );
}
