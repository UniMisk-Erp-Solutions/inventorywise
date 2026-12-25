import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

export interface Product {
  id: string;
  name: string;
  sku: string | null;
  barcode_value: string | null;
  barcode_type: string | null;
  category_id: string | null;
  category?: { id: string; name: string; color: string | null } | null;
  cost_price: number | null;
  selling_price: number | null;
  reorder_level: number | null;
  track_stock: boolean | null;
  unit: string | null;
  default_location_id: string | null;
  default_location?: { id: string; name: string } | null;
  org_id: string;
  created_at: string;
  updated_at: string;
  total_qty?: number;
  primary_image?: string | null;
}

export function useProducts() {
  const { currentOrg } = useAuth();

  return useQuery({
    queryKey: ["products", currentOrg?.id],
    queryFn: async () => {
      if (!currentOrg?.id) return [];
      
      const { data, error } = await supabase
        .from("products")
        .select(`
          *,
          category:categories(id, name, color),
          default_location:locations!products_default_location_id_fkey(id, name),
          stock_current(total_qty),
          product_images(id, url, is_primary)
        `)
        .eq("org_id", currentOrg.id)
        .order("name");

      if (error) throw error;
      
      return (data || []).map(p => ({
        ...p,
        total_qty: p.stock_current?.[0]?.total_qty || 0,
        primary_image: p.product_images?.find(img => img.is_primary)?.url || p.product_images?.[0]?.url || null,
      })) as Product[];
    },
    enabled: !!currentOrg?.id,
  });
}

export function useCreateProduct() {
  const queryClient = useQueryClient();
  const { currentOrg } = useAuth();

  return useMutation({
    mutationFn: async (product: { name: string; sku?: string; barcode_value?: string; category_id?: string; cost_price?: number; selling_price?: number; reorder_level?: number }) => {
      if (!currentOrg?.id) throw new Error("No organization selected");
      
      const { data, error } = await supabase
        .from("products")
        .insert({ ...product, org_id: currentOrg.id })
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      toast.success("Product created successfully");
    },
    onError: (error) => {
      toast.error("Failed to create product: " + error.message);
    },
  });
}

export function useDeleteProduct() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (productId: string) => {
      const { error } = await supabase
        .from("products")
        .delete()
        .eq("id", productId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      toast.success("Product deleted successfully");
    },
    onError: (error) => {
      toast.error("Failed to delete product: " + error.message);
    },
  });
}
