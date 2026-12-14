import { apiRequest } from './apiClient';

export function getManagerAnalyticsOverview({ startDate, endDate, signal } = {}) {
  const params = new URLSearchParams();
  if (startDate) params.set('start_date', startDate);
  if (endDate) params.set('end_date', endDate);
  const query = params.toString();
  const path = query
    ? `/api/manager/analytics/overview?${query}`
    : '/api/manager/analytics/overview';

  return apiRequest(path, {
    method: 'GET',
    signal,
  });
}
