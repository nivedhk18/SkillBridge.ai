import { apiRequest } from './apiClient';

export function getManagerTasksOverview(signal) {
  return apiRequest('/api/manager/tasks-overview', { signal });
}

export function createManagerTask(payload, signal) {
  return apiRequest('/api/manager/tasks', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
  });
}

export function updateManagerTask(taskId, payload, signal) {
  return apiRequest(`/api/manager/tasks/${encodeURIComponent(taskId)}`, {
    method: 'PATCH',
    body: payload,
    signal,
  });
}

export function getManagerAllocations(signal) {
  return apiRequest('/api/manager/allocations', { signal });
}
