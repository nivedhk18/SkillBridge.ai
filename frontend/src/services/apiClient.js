import { supabase } from './supabaseClient';

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || ''
).replace(/\/+$/, '');

/**
 * Centralized HTTP client for communicating with the FastAPI backend.
 * Automatically attaches the Supabase access token when available.
 */
export async function apiRequest(path, options = {}) {
  if (!API_BASE_URL) {
    throw new Error(
      'VITE_API_BASE_URL is not configured. Set it in frontend/.env.'
    );
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const { headers, accessToken, skipAuth = false, ...restOptions } = options;

  let bearerToken = accessToken || null;
  if (!skipAuth && !bearerToken && !headers?.Authorization) {
    const { data } = await supabase.auth.getSession();
    bearerToken = data?.session?.access_token || null;
  }

  const requestHeaders = {
    Accept: 'application/json',
    ...headers,
  };

  let requestBody = restOptions.body;
  const isFormData = typeof FormData !== 'undefined' && requestBody instanceof FormData;
  if (
    requestBody !== undefined &&
    requestBody !== null &&
    !isFormData &&
    typeof requestBody === 'object' &&
    !(requestBody instanceof Blob) &&
    !(requestBody instanceof URLSearchParams) &&
    !(requestBody instanceof ArrayBuffer)
  ) {
    requestBody = JSON.stringify(requestBody);
  }

  if (
    requestBody !== undefined &&
    requestBody !== null &&
    !isFormData &&
    !requestHeaders['Content-Type'] &&
    !requestHeaders['content-type']
  ) {
    requestHeaders['Content-Type'] = 'application/json';
  }

  if (bearerToken && !requestHeaders.Authorization) {
    requestHeaders.Authorization = `Bearer ${bearerToken}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${normalizedPath}`, {
      ...restOptions,
      body: requestBody,
      headers: requestHeaders,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw err;
    }
    throw new Error(
      `Unable to reach the backend server at ${API_BASE_URL}. Please verify the FastAPI backend is running.`
    );
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    let detail = `Request failed with status ${response.status}`;
    if (typeof data === 'object' && data !== null && 'detail' in data) {
      if (Array.isArray(data.detail)) {
        detail = data.detail
          .map((item) => item?.msg || JSON.stringify(item))
          .join('; ');
      } else if (typeof data.detail === 'string') {
        detail = data.detail;
      }
    }
    const error = new Error(detail);
    error.status = response.status;
    throw error;
  }

  return data;
}

/**
 * Verify connectivity to the FastAPI backend health-check endpoint (`GET /`).
 */
export function checkBackendHealth(signal) {
  return apiRequest('/', { method: 'GET', signal, skipAuth: true });
}
