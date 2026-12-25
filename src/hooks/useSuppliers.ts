import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

export interface Supplier {
  id: string;
  name: string;
  contact_info: Record<string, unknown> | null;
  org_id: string;
  created_at: string;
}

export function useSuppliers() {
  const { currentOrg } = useAuth();

  return useQuery({
    queryKey: ["suppliers", currentOrg?.id],
    queryFn: async () => {
      if (!currentOrg?.id) return [];
      
      const { data, error } = await supabase
        .from("suppliers")
        .select("*")
        .eq("org_id", currentOrg.id)
        .order("name");

      if (error) throw error;
      return data as Supplier[];
    },
    enabled: !!currentOrg?.id,
  });
}

export function useCreateSupplier() {
  const queryClient = useQueryClient();
  const { currentOrg } = useAuth();

  return useMutation({
    mutationFn: async (supplier: { name: string }) => {
      if (!currentOrg?.id) throw new Error("No organization selected");
      
      const { data, error } = await supabase
        .from("suppliers")
        .insert({ ...supplier, org_id: currentOrg.id })
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      toast.success("Supplier created successfully");
    },
    onError: (error) => {
      toast.error("Failed to create supplier: " + error.message);
    },
  });
}
