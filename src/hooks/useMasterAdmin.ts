import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export function useMasterAdmin() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["masterAdminCheck", user?.id],
    queryFn: async () => {
      if (!user) return false;

      const { data, error } = await supabase.rpc("is_platform_master_admin", {
        _user_id: user.id,
      });

      if (error) {
        console.error("Error checking master admin status:", error);
        return false;
      }

      return data === true;
    },
    enabled: !!user,
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes
  });
}

export function useAllOrganizations() {
  const { data: isMasterAdmin } = useMasterAdmin();

  return useQuery({
    queryKey: ["allOrganizations"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("organizations")
        .select(`
          *,
          org_members (
            id,
            user_id,
            role,
            status
          )
        `)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data;
    },
    enabled: isMasterAdmin === true,
  });
}

export function useAllUsers() {
  const { data: isMasterAdmin } = useMasterAdmin();

  return useQuery({
    queryKey: ["allUsers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select(`
          *,
          org_members (
            id,
            org_id,
            role,
            status,
            organizations (
              id,
              name
            )
          )
        `)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data;
    },
    enabled: isMasterAdmin === true,
  });
}

export function usePlatformStats() {
  const { data: isMasterAdmin } = useMasterAdmin();

  return useQuery({
    queryKey: ["platformStats"],
    queryFn: async () => {
      // Get total organizations
      const { count: orgCount } = await supabase
        .from("organizations")
        .select("*", { count: "exact", head: true });

      // Get total users
      const { count: userCount } = await supabase
        .from("profiles")
        .select("*", { count: "exact", head: true });

      // Get total products across all orgs
      const { count: productCount } = await supabase
        .from("products")
        .select("*", { count: "exact", head: true });

      // Get total locations across all orgs
      const { count: locationCount } = await supabase
        .from("locations")
        .select("*", { count: "exact", head: true });

      return {
        totalOrganizations: orgCount || 0,
        totalUsers: userCount || 0,
        totalProducts: productCount || 0,
        totalLocations: locationCount || 0,
      };
    },
    enabled: isMasterAdmin === true,
  });
}
