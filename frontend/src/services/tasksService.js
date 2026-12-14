import { apiRequest } from './apiClient';

/**
 * List tasks assigned to the currently authenticated employee.
 */
export function getMyTasks({ allocationStatus, signal } = {}) {
  const params = new URLSearchParams();
  if (allocationStatus && allocationStatus !== 'All') {
    params.set('allocation_status', allocationStatus);
  }
  const query = params.toString();
  const path = query ? `/api/tasks?${query}` : '/api/tasks';

  return apiRequest(path, {
    method: 'GET',
    signal,
  });
}

/**
 * Fetch details, allocation, progress, and required skills for one assigned task.
 */
export function getMyTaskDetail(taskId, signal) {
  return apiRequest(`/api/tasks/${encodeURIComponent(taskId)}`, {
    method: 'GET',
    signal,
  });
}

/**
 * Create the initial progress record for the employee's active allocation.
 */
export function createTaskProgress(taskId, payload) {
  return apiRequest(`/api/tasks/${encodeURIComponent(taskId)}/progress`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

/**
 * Update the existing progress record for the employee's active allocation.
 */
export function updateTaskProgress(taskId, payload) {
  return apiRequest(`/api/tasks/${encodeURIComponent(taskId)}/progress`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}
