import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { api, getToken, removeToken, setToken } from "../lib/api";
import { track } from "../lib/analytics";
import type { User } from "../lib/types";

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (data: { name: string; email: string; phone?: string; password: string }) => Promise<User>;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!getToken()) {
        setLoading(false);
        return;
      }
      try {
        const me = await api<User>("/me");
        if (active) setUser(me);
      } catch {
        removeToken();
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    window.addEventListener("ruralclap:unauthorized", onUnauthorized);
    return () => window.removeEventListener("ruralclap:unauthorized", onUnauthorized);
  }, []);

  const login = async (email: string, password: string) => {
    const data = await api<{ token: string; user: User }>("/auth/login", {
      method: "POST",
      body: { email, password },
      skipAuth: true,
    });
    setToken(data.token);
    setUser(data.user);
    track("login", { method: "email", role: data.user.role });
    return data.user;
  };

  const register = async (payload: { name: string; email: string; phone?: string; password: string }) => {
    const data = await api<{ token: string; user: User }>("/auth/register", {
      method: "POST",
      body: payload,
      skipAuth: true,
    });
    setToken(data.token);
    setUser(data.user);
    track("signup", { method: "email", role: data.user.role });
    return data.user;
  };

  const logout = () => {
    removeToken();
    setUser(null);
  };

  return <AuthContext.Provider value={{ user, loading, login, register, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
