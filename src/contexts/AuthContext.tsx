import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { User, Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

interface Organization {
  id: string;
  name: string;
  mode: "HOUSEHOLD" | "WORKSHOP" | "BOTH";
  logo_url: string | null;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  organizations: Organization[];
  currentOrg: Organization | null;
  setCurrentOrg: (org: Organization) => void;
  refreshOrganizations: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [currentOrg, setCurrentOrg] = useState<Organization | null>(null);

  useEffect(() => {
    // Set up auth state listener first
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        setSession(session);
        setUser(session?.user ?? null);
        
        if (session?.user) {
          // Defer fetching organizations
          setTimeout(() => {
            fetchOrganizations(session.user.id);
          }, 0);
        } else {
          setOrganizations([]);
          setCurrentOrg(null);
        }
      }
    );

    // Then check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      
      if (session?.user) {
        fetchOrganizations(session.user.id);
      }
      
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const fetchOrganizations = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from("org_members")
        .select(`
          org_id,
          organizations (
            id,
            name,
            mode,
            logo_url
          )
        `)
        .eq("user_id", userId)
        .eq("status", "active");

      if (error) {
        console.error("Error fetching organizations:", error);
        return;
      }

      const orgs = data
        ?.map((m) => m.organizations as unknown as Organization)
        .filter(Boolean) || [];
      
      setOrganizations(orgs);
      
      // Set current org from localStorage or first available
      const savedOrgId = localStorage.getItem("currentOrgId");
      const savedOrg = orgs.find((o) => o.id === savedOrgId);
      
      if (savedOrg) {
        setCurrentOrg(savedOrg);
      } else if (orgs.length > 0) {
        setCurrentOrg(orgs[0]);
        localStorage.setItem("currentOrgId", orgs[0].id);
      }
    } catch (err) {
      console.error("Error fetching organizations:", err);
    }
  };

  const refreshOrganizations = async () => {
    if (user) {
      await fetchOrganizations(user.id);
    }
  };

  const handleSetCurrentOrg = (org: Organization) => {
    setCurrentOrg(org);
    localStorage.setItem("currentOrgId", org.id);
  };

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    return { error };
  };

  const signUp = async (email: string, password: string, fullName: string) => {
    const redirectUrl = `${window.location.origin}/dashboard`;
    
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: redirectUrl,
        data: {
          full_name: fullName,
        },
      },
    });
    return { error };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setOrganizations([]);
    setCurrentOrg(null);
    localStorage.removeItem("currentOrgId");
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        loading,
        signIn,
        signUp,
        signOut,
        organizations,
        currentOrg,
        setCurrentOrg: handleSetCurrentOrg,
        refreshOrganizations,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
