import { apiRequest } from './apiClient';

/**
 * Fetch tasks created by the authenticated manager.
 */
export function getManagerTasks(signal) {
  return apiRequest('/api/manager/tasks', {
    method: 'GET',
    signal,
  });
}

/**
 * Request read-only AI employee recommendations and explanations for a manager task.
 */
export function getAgentRecommendations(taskId, signal) {
  const normalizedTaskId = String(taskId ?? '').trim();
  if (!normalizedTaskId) {
    throw new Error('A valid task ID is required.');
  }

  return apiRequest(
    `/api/manager/tasks/${encodeURIComponent(normalizedTaskId)}/agent-recommendations`,
    {
      method: 'POST',
      signal,
    }
  );
}

/**
 * Allocate a manager-owned task to an explicitly approved team employee.
 */
export function allocateTaskToEmployee(taskId, employeeId, signal) {
  const normalizedTaskId = String(taskId ?? '').trim();
  const normalizedEmployeeId = String(employeeId ?? '').trim();
  if (!normalizedTaskId) {
    throw new Error('A valid task ID is required.');
  }
  if (!normalizedEmployeeId) {
    throw new Error('A valid employee ID is required.');
  }

  return apiRequest(
    `/api/manager/tasks/${encodeURIComponent(normalizedTaskId)}/allocations`,
    {
      method: 'POST',
      body: JSON.stringify({ employee_id: normalizedEmployeeId }),
      signal,
    }
  );
}
