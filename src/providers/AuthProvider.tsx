import { useCallback, useEffect, useState } from "react";

import { AUTH_TOKEN_KEY, BACKEND_BASE_URL } from "@/config";
import { AuthContext } from "@/contexts";
import { useStoredValue, useFetch } from "@/hooks";
import type { Token, User } from "@/interfaces";
import { appFetch } from "@/lib/http";

const DEFAULT_SESSION_EXPIRY = 7 * 24 * 60 * 60 * 1000;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { value: storedToken, setValue: setStoredToken } = useStoredValue<Token>(AUTH_TOKEN_KEY, {
    token: null,
    expiresIn: 0,
  });
  const [loading, setLoading] = useState(true);
  const { value: currentUser, setValue: setCurrentUser } = useStoredValue<User | null>(
    "user",
    null,
  );

  const fetchUserData = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride ?? storedToken?.token;

      if (!token) {
        setCurrentUser(null);
        return;
      }

      try {
        const response = await appFetch(new URL("/users/me", BACKEND_BASE_URL), {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        });

        if (response.ok) {
          const data = await response.json();
          setCurrentUser(data);
        } else if (response.status === 401 || response.status === 403) {
          setCurrentUser(null);
        }
      } catch (err) {
        console.error("Error fetching user data:", err);
      }
    },
    [storedToken?.token, setCurrentUser],
  );

  const setSessionToken = useCallback(
    async (token: string, expiresIn?: number) => {
      setStoredToken({
        token,
        expiresIn: expiresIn ?? DEFAULT_SESSION_EXPIRY,
        createdAt: Date.now(),
      });
      await fetchUserData(token);
    },
    [setStoredToken, fetchUserData],
  );

  const signOut = useCallback(() => {
    if (storedToken?.token) {
      appFetch(new URL("/logout", BACKEND_BASE_URL), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${storedToken.token}`,
        },
      }).catch(() => {});
    }
    setStoredToken({ token: null, expiresIn: 0, createdAt: undefined });
    setCurrentUser(null);
    useFetch.clearCache();
  }, [storedToken?.token, setStoredToken, setCurrentUser]);

  const isAuthenticated = useCallback(() => !!storedToken?.token, [storedToken]);

  const checkTokenValidity = useCallback(() => {
    if (storedToken?.expiresIn && storedToken?.token && storedToken?.createdAt) {
      return Date.now() - (storedToken.createdAt || 0) < storedToken.expiresIn;
    }
    return false;
  }, [storedToken]);

  useEffect(() => {
    const bootstrap = async () => {
      try {
        if (storedToken?.token) {
          await fetchUserData();
        }
      } catch (err) {
        console.error("Auth bootstrap failed:", err);
      } finally {
        setLoading(false);
      }
    };

    bootstrap();
  }, [storedToken?.token, fetchUserData]);

  return (
    <AuthContext.Provider
      value={{
        token: storedToken?.token || null,
        isAuthenticated,
        checkTokenValidity,
        setSessionToken,
        signOut,
        loading,
        currentUser,
        fetchUserData,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
