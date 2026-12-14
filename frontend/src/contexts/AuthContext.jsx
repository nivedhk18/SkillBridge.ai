import { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { authService } from '../services/authService';
import { supabase } from '../services/supabaseClient';

export const AuthContext = createContext(null);

const UNAUTHENTICATED_STATE = {
  isAuthenticated: false,
  role: null,
  user: null,
};

/**
 * Provides Supabase-backed authentication state, FastAPI profile hydration,
 * session restoration across refreshes, and logout.
 */
export function AuthProvider({ children }) {
  const [authState, setAuthState] = useState(UNAUTHENTICATED_STATE);
  const [isLoading, setIsLoading] = useState(true);
  const authEpochRef = useRef(0);

  useEffect(() => {
    let active = true;
    const initEpoch = ++authEpochRef.current;

    async function initSession() {
      try {
        const restored = await authService.restoreSession();
        if (active && authEpochRef.current === initEpoch) {
          setAuthState(restored);
        }
      } catch {
        if (active && authEpochRef.current === initEpoch) {
          setAuthState(UNAUTHENTICATED_STATE);
        }
      } finally {
        if (active && authEpochRef.current === initEpoch) {
          setIsLoading(false);
        }
      }
    }

    initSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      // INITIAL_SESSION is already handled by initSession() via restoreSession();
      // incrementing authEpochRef here would prevent initSession() from clearing isLoading.
      if (event === 'INITIAL_SESSION') {
        return;
      }

      if (event === 'SIGNED_OUT') {
        authEpochRef.current += 1;
        setAuthState(UNAUTHENTICATED_STATE);
        setIsLoading(false);
        return;
      }

      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        if (!session?.access_token) {
          authEpochRef.current += 1;
          setAuthState(UNAUTHENTICATED_STATE);
          setIsLoading(false);
          return;
        }

        const eventEpoch = ++authEpochRef.current;
        authService
          .fetchBackendUserProfile(session.access_token)
          .then((user) => {
            if (active && authEpochRef.current === eventEpoch) {
              setAuthState({
                isAuthenticated: true,
                role: user.role,
                user,
              });
              setIsLoading(false);
            }
          })
          .catch(async () => {
            await authService.logout();
            if (active && authEpochRef.current === eventEpoch) {
              setAuthState(UNAUTHENTICATED_STATE);
              setIsLoading(false);
            }
          });
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const login = useCallback(async (email, password) => {
    const loginEpoch = ++authEpochRef.current;
    setAuthState(UNAUTHENTICATED_STATE);
    const nextState = await authService.loginWithPassword(email, password);
    authEpochRef.current = loginEpoch + 1;
    setAuthState(nextState);
    setIsLoading(false);
    return nextState.user;
  }, []);

  const logout = useCallback(async () => {
    authEpochRef.current += 1;
    setAuthState(UNAUTHENTICATED_STATE);
    setIsLoading(false);
    await authService.logout();
  }, []);

  const value = useMemo(
    () => ({
      isAuthenticated: authState.isAuthenticated,
      isLoading,
      role: authState.role,
      user: authState.user,
      login,
      logout,
    }),
    [authState.isAuthenticated, authState.role, authState.user, isLoading, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
