import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { authRequest, getToken, setToken, SIGNED_OUT } from "@/lib/session";

export interface User { id: string; email: string; full_name: string }
export interface Organization { id: string; name: string; role: string }

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  /** Chooses a password with a one-time link, which also signs in. */
  setPassword: (link: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  organizations: Organization[];
  currentOrg: Organization | null;
  setCurrentOrg: (org: Organization) => void;
  refreshOrganizations: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [orgId, setOrgId] = useState(() => localStorage.getItem("currentOrgId"));
  const [loading, setLoading] = useState(() => !!getToken());
  const currentOrg = organizations.find((o) => o.id === orgId) ?? organizations[0] ?? null;

  const clear = useCallback(() => { setUser(null); setOrganizations([]); }, []);

  const load = useCallback(async () => {
    if (!getToken()) return clear();
    const me = await authRequest<{ user: User; organizations: Organization[] }>("/me");
    setUser(me.user);
    setOrganizations(me.organizations);
  }, [clear]);

  useEffect(() => {
    load().catch(() => undefined).finally(() => setLoading(false));
    window.addEventListener(SIGNED_OUT, clear);
    return () => window.removeEventListener(SIGNED_OUT, clear);
  }, [load, clear]);

  const enter = async (path: string, body: object) => {
    const { token } = await authRequest<{ token: string }>(path, body);
    setToken(token);
    await load();
  };

  const signOut = async () => {
    await authRequest("/logout", {}).catch(() => undefined);
    setToken(null);
    localStorage.removeItem("currentOrgId");
    clear();
  };

  const setCurrentOrg = (org: Organization) => {
    setOrgId(org.id);
    localStorage.setItem("currentOrgId", org.id);
  };

  return (
    <AuthContext.Provider value={{
      user, loading, organizations, currentOrg, setCurrentOrg, signOut, refreshOrganizations: load,
      signIn: (email, password) => enter("/login", { email, password }),
      setPassword: (link, password) => enter("/set-password", { token: link, password }),
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
