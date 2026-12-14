import { apiRequest } from './apiClient';

/**
 * Fetch the authenticated employee's user and employee profile from FastAPI.
 */
export function getMyProfile(signal) {
  return apiRequest('/api/profile', {
    method: 'GET',
    signal,
  });
}

/**
 * Fetch the authenticated employee's assigned skills.
 */
export function getMySkills(signal) {
  return apiRequest('/api/profile/skills', {
    method: 'GET',
    signal,
  });
}

/**
 * Fetch the catalog of available skills for selection when adding a skill.
 */
export function getAvailableSkills(signal) {
  return apiRequest('/api/profile/available-skills', {
    method: 'GET',
    signal,
  });
}

/**
 * Add a new skill to the authenticated employee's profile.
 */
export function addMySkill(payload) {
  return apiRequest('/api/profile/skills', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

/**
 * Update proficiency level or years of experience for an employee skill.
 */
export function updateMySkill(employeeSkillId, payload) {
  return apiRequest(`/api/profile/skills/${encodeURIComponent(employeeSkillId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

/**
 * Remove a skill from the authenticated employee's profile.
 */
export function deleteMySkill(employeeSkillId) {
  return apiRequest(`/api/profile/skills/${encodeURIComponent(employeeSkillId)}`, {
    method: 'DELETE',
  });
}

/**
 * Fetch the authenticated employee's submitted skill requests.
 */
export function getMySkillRequests(signal) {
  return apiRequest('/api/profile/skill-requests', {
    method: 'GET',
    signal,
  });
}

/**
 * Submit a new skill request for manager approval.
 */
export function createMySkillRequest(payload, signal) {
  return apiRequest('/api/profile/skill-requests', {
    method: 'POST',
    body: payload,
    signal,
  });
}

/**
 * Fetch task-based deterministic skill gap analysis for the authenticated employee.
 */
export function getMySkillGapAnalysis(signal) {
  return apiRequest('/api/profile/skill-gap-analysis', {
    method: 'GET',
    signal,
  });
}
