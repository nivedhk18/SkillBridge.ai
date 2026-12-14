import { Navigate, Route, Routes } from 'react-router-dom';
import { ROLES } from '../data/navigation';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { LoginPage } from '../pages/auth/LoginPage';
import { NotFound } from '../pages/NotFound';
import { ProtectedRoute } from './ProtectedRoute';

// Manager pages
import { ManagerDashboard } from '../pages/manager/ManagerDashboard';
import { MyEmployees } from '../pages/manager/MyEmployees';
import { EmployeeDetail } from '../pages/manager/EmployeeDetail';
import { TaskManagement } from '../pages/manager/TaskManagement';
import { AITaskAllocation } from '../pages/manager/AITaskAllocation';
import { AllocationApproval } from '../pages/manager/AllocationApproval';
import { WorkloadMonitoring } from '../pages/manager/WorkloadMonitoring';
import { ReportsAnalytics } from '../pages/manager/ReportsAnalytics';
import { ManagerSettings } from '../pages/manager/ManagerSettings';

// Employee pages
import { EmployeeDashboard } from '../pages/employee/EmployeeDashboard';
import { MyProfile } from '../pages/employee/MyProfile';
import { MyTasks } from '../pages/employee/MyTasks';
import { TaskProgress } from '../pages/employee/TaskProgress';
import { MyWorkload } from '../pages/employee/MyWorkload';
import { AssignmentHistory } from '../pages/employee/AssignmentHistory';
import { SkillGapAnalysis } from '../pages/employee/SkillGapAnalysis';
import { TrainingRecommendations } from '../pages/employee/TrainingRecommendations';
import { EmployeeSettings } from '../pages/employee/EmployeeSettings';

// Admin pages
import { AdminDashboard } from '../pages/admin/AdminDashboard';
import { UserGovernance } from '../pages/admin/UserGovernance';
import { SkillTaxonomy } from '../pages/admin/SkillTaxonomy';
import { AIEngineConfiguration } from '../pages/admin/AIEngineConfiguration';
import { AuditLogs } from '../pages/admin/AuditLogs';
import { AdminAnalytics } from '../pages/admin/AdminAnalytics';
import { SystemSettings } from '../pages/admin/SystemSettings';

function RootRedirect() {
  return <Navigate to="/login" replace />;
}

/**
 * Central application route configuration partitioned by role.
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route path="/login" element={<LoginPage />} />

      {/* Manager Routes */}
      <Route element={<ProtectedRoute allowedRoles={[ROLES.MANAGER]} />}>
        <Route path="/manager" element={<DashboardLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<ManagerDashboard />} />
          <Route path="employees" element={<MyEmployees />} />
          <Route path="employees/:employeeId" element={<EmployeeDetail />} />
          <Route path="tasks" element={<TaskManagement />} />
          <Route path="ai-allocation" element={<AITaskAllocation />} />
          <Route path="allocation-approval" element={<AllocationApproval />} />
          <Route path="workload" element={<WorkloadMonitoring />} />
          <Route path="reports" element={<ReportsAnalytics />} />
          <Route path="settings" element={<ManagerSettings />} />
        </Route>
      </Route>

      {/* Employee Routes */}
      <Route element={<ProtectedRoute allowedRoles={[ROLES.EMPLOYEE]} />}>
        <Route path="/employee" element={<DashboardLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<EmployeeDashboard />} />
          <Route path="profile" element={<MyProfile />} />
          <Route path="tasks" element={<MyTasks />} />
          <Route path="task-progress" element={<TaskProgress />} />
          <Route path="workload" element={<MyWorkload />} />
          <Route path="assignment-history" element={<AssignmentHistory />} />
          <Route path="skill-gap-analysis" element={<SkillGapAnalysis />} />
          <Route path="training" element={<TrainingRecommendations />} />
          <Route path="settings" element={<EmployeeSettings />} />
        </Route>
      </Route>

      {/* Admin Routes */}
      <Route element={<ProtectedRoute allowedRoles={[ROLES.ADMIN]} />}>
        <Route path="/admin" element={<DashboardLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<AdminDashboard />} />
          <Route path="users" element={<UserGovernance />} />
          <Route path="skills" element={<SkillTaxonomy />} />
          <Route path="ai-configuration" element={<AIEngineConfiguration />} />
          <Route path="audit-logs" element={<AuditLogs />} />
          <Route path="analytics" element={<AdminAnalytics />} />
          <Route path="settings" element={<SystemSettings />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
