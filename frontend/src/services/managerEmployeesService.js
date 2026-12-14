import { apiRequest } from './apiClient';

export function getManagerEmployees(signal) {
  return apiRequest('/api/manager/employees', { signal });
}

export function getManagerEmployeeDetail(employeeId, signal) {
  return apiRequest(`/api/manager/employees/${encodeURIComponent(employeeId)}`, {
    signal,
  });
}

export function getManagerAvailableSkills(signal) {
  return apiRequest('/api/manager/available-skills', { signal });
}

export function createManagerCatalogSkill(name, signal) {
  return apiRequest('/api/manager/skills', {
    method: 'POST',
    body: { skill_name: name },
    signal,
  });
}

export function addManagerEmployeeSkill(employeeId, payload, signal) {
  return apiRequest(`/api/manager/employees/${encodeURIComponent(employeeId)}/skills`, {
    method: 'POST',
    body: payload,
    signal,
  });
}

export function updateManagerEmployeeSkill(employeeId, employeeSkillId, payload, signal) {
  return apiRequest(
    `/api/manager/employees/${encodeURIComponent(employeeId)}/skills/${encodeURIComponent(employeeSkillId)}`,
    {
      method: 'PATCH',
      body: payload,
      signal,
    },
  );
}

export function deleteManagerEmployeeSkill(employeeId, employeeSkillId, signal) {
  return apiRequest(
    `/api/manager/employees/${encodeURIComponent(employeeId)}/skills/${encodeURIComponent(employeeSkillId)}`,
    {
      method: 'DELETE',
      signal,
    },
  );
}

export function getManagerEmployeeSkillRequests(employeeId, signal) {
  return apiRequest(
    `/api/manager/employees/${encodeURIComponent(employeeId)}/skill-requests`,
    { signal },
  );
}

export function approveManagerEmployeeSkillRequest(employeeId, requestId, signal) {
  return apiRequest(
    `/api/manager/employees/${encodeURIComponent(employeeId)}/skill-requests/${encodeURIComponent(requestId)}/approve`,
    {
      method: 'POST',
      signal,
    },
  );
}

export function rejectManagerEmployeeSkillRequest(employeeId, requestId, signal) {
  return apiRequest(
    `/api/manager/employees/${encodeURIComponent(employeeId)}/skill-requests/${encodeURIComponent(requestId)}/reject`,
    {
      method: 'POST',
      signal,
    },
  );
}
