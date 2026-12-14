import { GitBranch } from 'lucide-react';
import { PagePlaceholder } from '../../components/common/PagePlaceholder';

export function SkillTaxonomy() {
  return (
    <PagePlaceholder
      title="Skill Taxonomy"
      description="Define and govern the standardized enterprise skill hierarchy used by AI matching and upskilling."
      icon={GitBranch}
      moduleCategory="Administrator Module"
      dashboardPath="/admin/dashboard"
      plannedFeatures={[
        'Categorized skill tree (Technical, Analytical, Behavioral, Domain)',
        'Proficiency level definitions and status lifecycle',
        'Skill taxonomy import, tagging, and deprecation tools',
      ]}
    />
  );
}
