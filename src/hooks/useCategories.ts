import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

export interface Category {
  id: string;
  name: string;
  color: string | null;
  org_id: string;
  created_at: string;
  product_count?: number;
}

export function useCategories() {
  const { currentOrg } = useAuth();

  return useQuery({
    queryKey: ["categories", currentOrg?.id],
    queryFn: async () => {
      if (!currentOrg?.id) return [];
      
      const { data, error } = await supabase
        .from("categories")
        .select("*")
        .eq("org_id", currentOrg.id)
        .order("name");

      if (error) throw error;
      
      // Get product counts for each category
      const { data: productCounts } = await supabase
        .from("products")
        .select("category_id")
        .eq("org_id", currentOrg.id);
      
      const countMap = new Map<string, number>();
      productCounts?.forEach(p => {
        if (p.category_id) {
          countMap.set(p.category_id, (countMap.get(p.category_id) || 0) + 1);
        }
      });

      return (data || []).map(cat => ({
        ...cat,
        product_count: countMap.get(cat.id) || 0,
      })) as Category[];
    },
    enabled: !!currentOrg?.id,
  });
}

export function useCreateCategory() {
  const queryClient = useQueryClient();
  const { currentOrg } = useAuth();

  return useMutation({
    mutationFn: async (category: { name: string; color?: string }) => {
      if (!currentOrg?.id) throw new Error("No organization selected");
      
      const { data, error } = await supabase
        .from("categories")
        .insert({ ...category, org_id: currentOrg.id })
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      toast.success("Category created successfully");
    },
    onError: (error) => {
      toast.error("Failed to create category: " + error.message);
    },
  });
}

export function useUpdateCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...updates }: { id: string; name?: string; color?: string }) => {
      const { data, error } = await supabase
        .from("categories")
        .update(updates)
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      toast.success("Category updated successfully");
    },
    onError: (error) => {
      toast.error("Failed to update category: " + error.message);
    },
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (categoryId: string) => {
      const { error } = await supabase
        .from("categories")
        .delete()
        .eq("id", categoryId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      toast.success("Category deleted successfully");
    },
    onError: (error) => {
      toast.error("Failed to delete category: " + error.message);
    },
  });
}
