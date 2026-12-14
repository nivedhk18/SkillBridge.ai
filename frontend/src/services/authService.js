import { ROLES } from '../data/navigation';
import { apiRequest } from './apiClient';
import { supabase } from './supabaseClient';

const ROLE_TITLES = {
  [ROLES.MANAGER]: 'Manager',
  [ROLES.EMPLOYEE]: 'Employee',
  [ROLES.ADMIN]: 'System Admin',
};

function computeInitials(name, email) {
  const source = (name || email || 'SB').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function formatUserProfile(profile) {
  if (!profile) {
    throw new Error('User profile not found.');
  }

  const normalizedRole = String(profile.role || '').trim().toLowerCase();
  if (!Object.values(ROLES).includes(normalizedRole)) {
    throw new Error('Your account role is not configured for this application.');
  }

  const displayName = (profile.name || profile.email || 'User').trim();
  const firstName = displayName.split(/\s+/)[0] || 'User';

  return {
    id: profile.user_id,
    user_id: profile.user_id,
    name: displayName,
    firstName,
    email: profile.email,
    role: normalizedRole,
    roleTitle: ROLE_TITLES[normalizedRole] || normalizedRole,
    account_status: profile.account_status,
    initials: computeInitials(displayName, profile.email),
  };
}

const LEGACY_SUPABASE_AUTH_KEY_REGEX = /^sb-[a-z0-9-]+-auth-token(?:-code-verifier)?$/i;

function clearLegacyLocalStorageAuth() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const keysToRemove = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && LEGACY_SUPABASE_AUTH_KEY_REGEX.test(key)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Ignore storage access errors in restricted browser contexts.
  }
}

async function safeSignOut() {
  const { error } = await supabase.auth.signOut();
  if (error) {
    await supabase.auth.signOut({ scope: 'local' });
  }
  clearLegacyLocalStorageAuth();
}

/**
 * Authentication service powered by Supabase Auth and FastAPI /api/auth/me.
 */
export const authService = {
  async fetchBackendUserProfile(accessToken) {
    const data = await apiRequest('/api/auth/me', {
      method: 'GET',
      accessToken,
    });
    return formatUserProfile(data?.user);
  },

  async loginWithPassword(email, password) {
    clearLegacyLocalStorageAuth();
    const { data: existingSessionData } = await supabase.auth.getSession();
    if (existingSessionData?.session) {
      await safeSignOut();
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error || !data?.session?.access_token) {
      throw new Error(error?.message || 'Invalid email or password.');
    }

    try {
      const user = await this.fetchBackendUserProfile(data.session.access_token);
      return {
        isAuthenticated: true,
        role: user.role,
        user,
      };
    } catch (err) {
      await safeSignOut();
      throw err;
    }
  },

  async restoreSession() {
    clearLegacyLocalStorageAuth();
    const { data, error } = await supabase.auth.getSession();
    const accessToken = data?.session?.access_token;

    if (error || !accessToken) {
      return { isAuthenticated: false, role: null, user: null };
    }

    try {
      const user = await this.fetchBackendUserProfile(accessToken);
      return {
        isAuthenticated: true,
        role: user.role,
        user,
      };
    } catch {
      await safeSignOut();
      return { isAuthenticated: false, role: null, user: null };
    }
  },

  async logout() {
    await safeSignOut();
  },
};
