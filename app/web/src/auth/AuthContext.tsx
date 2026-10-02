import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export interface AuthUser {
  name: string;
  username: string;
  email: string;
  role: string;
  permissions: string[];
}

interface AuthState {
  user: AuthUser | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  loading: boolean;
}

const AuthCtx = createContext<AuthState | null>(null);
const STORAGE_KEY = "custodian.session";

// Demo directory — used when the API is not reachable yet (front-end preview mode).
// Once the backend + Supabase are live, login() hits POST /api/auth/login instead.
const DEMO_USERS: Record<string, { password: string; user: AuthUser }> = {
  admin: {
    password: "custodian",
    user: {
      name: "Ayesha Rahman",
      username: "admin",
      email: "a.rahman@ufintech.com.bd",
      role: "Custody Operations Head",
      permissions: ["*"],
    },
  },
  compliance: {
    password: "custodian",
    user: {
      name: "Tanvir Hasan",
      username: "compliance",
      email: "t.hasan@ufintech.com.bd",
      role: "Compliance Officer",
      permissions: ["aml.*", "regulatory.*", "custody.read"],
    },
  },
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        setUser(JSON.parse(raw));
      } catch {
        localStorage.removeItem(STORAGE_KEY);
      }
    }
    setLoading(false);
  }, []);

  async function login(username: string, password: string) {
    // Try the real API first.
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (res.ok) {
        const data = await res.json();
        const u: AuthUser = data.user;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(u));
        if (data.token) localStorage.setItem("custodian.token", data.token);
        setUser(u);
        return;
      }
      if (res.status === 401) throw new Error("Invalid username or password.");
    } catch (err) {
      // API unreachable → fall through to demo auth (preview mode).
      if (err instanceof Error && err.message.includes("Invalid")) throw err;
    }

    const entry = DEMO_USERS[username.toLowerCase()];
    if (!entry || entry.password !== password) {
      throw new Error("Invalid username or password.");
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entry.user));
    setUser(entry.user);
  }

  function logout() {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem("custodian.token");
    setUser(null);
  }

  const value = useMemo(() => ({ user, login, logout, loading }), [user, loading]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
