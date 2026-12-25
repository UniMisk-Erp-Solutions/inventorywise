import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Json, Database } from "@/integrations/supabase/types";

type AppRole = Database["public"]["Enums"]["app_role"];

export interface OrganizationDetails {
  id: string;
  name: string;
  mode: "HOUSEHOLD" | "WORKSHOP" | "BOTH";
  logo_url: string | null;
  join_code: string | null;
  primary_color: string | null;
  secondary_color: string | null;
  settings: Record<string, unknown> | null;
}

export function useOrganizationDetails() {
  const { currentOrg } = useAuth();

  return useQuery({
    queryKey: ["organization-details", currentOrg?.id],
    queryFn: async () => {
      if (!currentOrg?.id) return null;
      
      const { data, error } = await supabase
        .from("organizations")
        .select("*")
        .eq("id", currentOrg.id)
        .single();

      if (error) throw error;
      return data as OrganizationDetails;
    },
    enabled: !!currentOrg?.id,
  });
}

export function useUpdateOrganization() {
  const queryClient = useQueryClient();
  const { refreshOrganizations } = useAuth();

  return useMutation({
    mutationFn: async ({ id, ...updates }: { 
      id: string; 
      name?: string; 
      mode?: "HOUSEHOLD" | "WORKSHOP" | "BOTH";
      logo_url?: string | null;
      primary_color?: string | null;
      secondary_color?: string | null;
      settings?: Json;
    }) => {
      const { data, error } = await supabase
        .from("organizations")
        .update(updates)
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["organization-details"] });
      refreshOrganizations();
      toast.success("Organization updated successfully");
    },
    onError: (error) => {
      toast.error("Failed to update organization: " + error.message);
    },
  });
}

export function useJoinOrganization() {
  const queryClient = useQueryClient();
  const { user, refreshOrganizations } = useAuth();

  return useMutation({
    mutationFn: async (joinCode: string) => {
      if (!user?.id) throw new Error("Not authenticated");
      
      const { data, error } = await supabase.rpc("join_org_by_code", {
        _user_id: user.id,
        _join_code: joinCode.toLowerCase().trim(),
      });

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["organizations"] });
      refreshOrganizations();
      toast.success("Successfully joined organization!");
    },
    onError: (error) => {
      toast.error(error.message || "Failed to join organization");
    },
  });
}

export function useRegenerateJoinCode() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (orgId: string) => {
      const { data, error } = await supabase.rpc("regenerate_join_code", {
        org_id: orgId,
      });

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["organization-details"] });
      toast.success("Join code regenerated");
    },
    onError: (error) => {
      toast.error("Failed to regenerate code: " + error.message);
    },
  });
}

export function useOrgMembers() {
  const { currentOrg } = useAuth();

  return useQuery({
    queryKey: ["org-members", currentOrg?.id],
    queryFn: async () => {
      if (!currentOrg?.id) return [];
      
      const { data, error } = await supabase
        .from("org_members")
        .select(`
          *,
          profile:profiles(id, email, full_name, avatar_url)
        `)
        .eq("org_id", currentOrg.id)
        .eq("status", "active");

      if (error) throw error;
      return data;
    },
    enabled: !!currentOrg?.id,
  });
}

export function useUpdateMemberRole() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ memberId, role }: { memberId: string; role: AppRole }) => {
      const { error } = await supabase
        .from("org_members")
        .update({ role })
        .eq("id", memberId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["org-members"] });
      toast.success("Role updated");
    },
    onError: (error) => {
      toast.error("Failed to update role: " + error.message);
    },
  });
}

export function useRemoveMember() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (memberId: string) => {
      const { error } = await supabase
        .from("org_members")
        .update({ status: "removed" })
        .eq("id", memberId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["org-members"] });
      toast.success("Member removed");
    },
    onError: (error) => {
      toast.error("Failed to remove member: " + error.message);
    },
  });
}
