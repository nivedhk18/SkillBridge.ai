import { GraduationCap } from 'lucide-react';
import { PagePlaceholder } from '../../components/common/PagePlaceholder';

export function TrainingRecommendations() {
  return (
    <PagePlaceholder
      title="Training Recommendations"
      description="Explore AI-curated courses and learning paths tailored to close your identified skill gaps."
      icon={GraduationCap}
      moduleCategory="Employee Module"
      dashboardPath="/employee/dashboard"
      plannedFeatures={[
        'Recommended, In Progress, and Completed course tabs',
        'Course duration, difficulty level, and skill impact',
        'Enrollment and learning progress tracking',
      ]}
    />
  );
}
