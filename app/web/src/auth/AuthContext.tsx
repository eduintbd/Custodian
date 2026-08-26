import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export interface AuthUser {
  id: number;
  username: string;
  roles: string[];
  scope: { type: "amc" | "trustee" | "custodian"; entityId: number | null };
  /** Display fields derived from the account, not stored server-side. */
  name: string;
  role: string;
}

interface AuthState {
  user: AuthUser | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  loading: boolean;
  has: (...roles: string[]) => boolean;
}

const AuthCtx = createContext<AuthState | null>(null);
const STORAGE_KEY = "custodian.session";
const TOKEN_KEY = "custodian.token";

/** Human-readable labels for the role names the API returns. */
const ROLE_LABELS: Record<string, string> = {
  asset_manager: "Asset Manager",
  custodian_ops: "Custody Operations",
  custodian_manager: "Custody Manager",
  compliance_officer: "Compliance Officer",
  trustee: "Trustee",
};

const DISPLAY_NAMES: Record<string, string> = {
  "ucb.amc": "Nusrat Jahan",
  "edge.amc": "Rafiq Chowdhury",
  "cust.ops": "Ayesha Rahman",
  "cust.mgr": "Imran Kabir",
  compliance: "Tanvir Hasan",
  "trustee.sl": "Farhana Islam",
};

interface LoginResponse {
  token: string;
  user: {
    id: number;
    username: string;
    roles: string[];
    scope: { type: "amc" | "trustee" | "custodian"; entityId: number | null };
  };
}

/**
 * True only for a session written by this build.
 *
 * Guards against a stored session from an earlier shape: restoring one made
 * `user.roles` undefined, and the first `has()` call threw during render,
 * unmounting the app to a blank page.
 */
function isCurrentShape(value: unknown): value is AuthUser {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Partial<AuthUser>;
  return (
    typeof v.username === "string" &&
    Array.isArray(v.roles) &&
    typeof v.scope === "object" &&
    v.scope !== null &&
    typeof v.scope.type === "string"
  );
}

function decorate(raw: LoginResponse["user"]): AuthUser {
  return {
    ...raw,
    name: DISPLAY_NAMES[raw.username] ?? raw.username,
    role: ROLE_LABELS[raw.roles[0] ?? ""] ?? "User",
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        // A session stored by an earlier build has a different shape (no roles
        // array, no scope). Restoring it crashed every page that calls has().
        // Anything that does not match the current shape is discarded.
        if (isCurrentShape(parsed)) {
          setUser(parsed);
        } else {
          localStorage.removeItem(STORAGE_KEY);
          localStorage.removeItem(TOKEN_KEY);
        }
      } catch {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(TOKEN_KEY);
      }
    }
    setLoading(false);
  }, []);

  /**
   * Authenticates against the API. There is deliberately no offline fallback:
   * a demo that appears to log in against a dead backend is worse than one
   * that visibly fails, because every screen after it would be a lie.
   */
  async function login(username: string, password: string) {
    let response: Response;
    try {
      response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
    } catch {
      throw new Error("Cannot reach the API. Is the server running on port 3001?");
    }

    if (response.status === 401) throw new Error("Invalid username or password.");
    if (!response.ok) throw new Error(`Login failed (${response.status}).`);

    const data = (await response.json()) as LoginResponse;
    const decorated = decorate(data.user);

    localStorage.setItem(TOKEN_KEY, data.token);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(decorated));
    setUser(decorated);
  }

  function logout() {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
  }

  const value = useMemo<AuthState>(
    () => ({
      user,
      login,
      logout,
      loading,
      // Defensive: never let a malformed session throw during render.
      has: (...roles: string[]) => roles.some((r) => user?.roles?.includes(r) ?? false),
    }),
    [user, loading],
  );

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
