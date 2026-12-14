import {
  LayoutDashboard,
  Users,
  ClipboardList,
  Sparkles,
  CheckSquare,
  Activity,
  BarChart3,
  UserCircle,
  TrendingUp,
  Clock,
  History,
  Target,
  GraduationCap,
  ShieldCheck,
  GitBranch,
  Sliders,
  FileText,
  LineChart,
} from 'lucide-react';

export const ROLES = {
  MANAGER: 'manager',
  EMPLOYEE: 'employee',
  ADMIN: 'admin',
};

export const ROLE_DEFAULT_ROUTES = {
  [ROLES.MANAGER]: '/manager/dashboard',
  [ROLES.EMPLOYEE]: '/employee/dashboard',
  [ROLES.ADMIN]: '/admin/dashboard',
};

export const ROLE_SEARCH_PLACEHOLDERS = {
  [ROLES.MANAGER]: 'Search anything...',
  [ROLES.EMPLOYEE]: 'Search tasks, training...',
  [ROLES.ADMIN]: 'Search anything...',
};

export const NAVIGATION_BY_ROLE = {
  [ROLES.MANAGER]: [
    {
      label: 'Dashboard',
      path: '/manager/dashboard',
      icon: LayoutDashboard,
    },
    {
      label: 'My Employees',
      path: '/manager/employees',
      icon: Users,
    },
    {
      label: 'Task Management',
      path: '/manager/tasks',
      icon: ClipboardList,
    },
    {
      label: 'AI Task Allocation',
      path: '/manager/ai-allocation',
      icon: Sparkles,
    },
    {
      label: 'Approved Allocations',
      path: '/manager/allocation-approval',
      icon: CheckSquare,
    },
    {
      label: 'Workload Monitoring',
      path: '/manager/workload',
      icon: Activity,
    },
    {
      label: 'Reports & Analytics',
      path: '/manager/reports',
      icon: BarChart3,
    },
  ],
  [ROLES.EMPLOYEE]: [
    {
      label: 'Dashboard',
      path: '/employee/dashboard',
      icon: LayoutDashboard,
    },
    {
      label: 'My Profile',
      path: '/employee/profile',
      icon: UserCircle,
    },
    {
      label: 'My Tasks',
      path: '/employee/tasks',
      icon: ClipboardList,
    },
    {
      label: 'Task Progress',
      path: '/employee/task-progress',
      icon: TrendingUp,
    },
    {
      label: 'My Workload',
      path: '/employee/workload',
      icon: Clock,
    },
    {
      label: 'Assignment History',
      path: '/employee/assignment-history',
      icon: History,
    },
    {
      label: 'Skill Gap Analysis',
      path: '/employee/skill-gap-analysis',
      icon: Target,
    },
    {
      label: 'Training Recommendations',
      path: '/employee/training',
      icon: GraduationCap,
    },
  ],
  [ROLES.ADMIN]: [
    {
      label: 'Dashboard',
      path: '/admin/dashboard',
      icon: LayoutDashboard,
    },
    {
      label: 'User Governance',
      path: '/admin/users',
      icon: ShieldCheck,
    },
    {
      label: 'Skill Taxonomy',
      path: '/admin/skills',
      icon: GitBranch,
    },
    {
      label: 'AI Engine Configuration',
      path: '/admin/ai-configuration',
      icon: Sliders,
    },
    {
      label: 'Audit Logs',
      path: '/admin/audit-logs',
      icon: FileText,
    },
    {
      label: 'Analytics',
      path: '/admin/analytics',
      icon: LineChart,
    },
  ],
};
