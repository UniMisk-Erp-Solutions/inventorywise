import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export interface DashboardStats {
  totalProducts: number;
  activeLocations: number;
  itemsReceivedToday: number;
  lowStockItems: number;
}

export function useDashboardStats() {
  const { currentOrg } = useAuth();

  return useQuery({
    queryKey: ["dashboard-stats", currentOrg?.id],
    queryFn: async (): Promise<DashboardStats> => {
      if (!currentOrg?.id) {
        return { totalProducts: 0, activeLocations: 0, itemsReceivedToday: 0, lowStockItems: 0 };
      }
      
      // Total products
      const { count: productsCount } = await supabase
        .from("products")
        .select("*", { count: "exact", head: true })
        .eq("org_id", currentOrg.id);

      // Active locations
      const { count: locationsCount } = await supabase
        .from("locations")
        .select("*", { count: "exact", head: true })
        .eq("org_id", currentOrg.id);

      // Items received today
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const { data: todayTransactions } = await supabase
        .from("stock_ledger")
        .select("qty")
        .eq("org_id", currentOrg.id)
        .eq("tx_type", "CHECK_IN")
        .gte("created_at", today.toISOString());
      
      const itemsReceivedToday = todayTransactions?.reduce((sum, t) => sum + t.qty, 0) || 0;

      // Low stock items
      const { data: productsWithStock } = await supabase
        .from("products")
        .select("id, reorder_level, stock_current(total_qty)")
        .eq("org_id", currentOrg.id)
        .eq("track_stock", true);

      const lowStockItems = productsWithStock?.filter(p => {
        const currentQty = p.stock_current?.[0]?.total_qty || 0;
        const reorderLevel = p.reorder_level || 0;
        return currentQty <= reorderLevel && reorderLevel > 0;
      }).length || 0;

      return {
        totalProducts: productsCount || 0,
        activeLocations: locationsCount || 0,
        itemsReceivedToday,
        lowStockItems,
      };
    },
    enabled: !!currentOrg?.id,
  });
}

export function useRecentActivity(limit = 10) {
  const { currentOrg } = useAuth();

  return useQuery({
    queryKey: ["recent-activity", currentOrg?.id, limit],
    queryFn: async () => {
      if (!currentOrg?.id) return [];
      
      const { data, error } = await supabase
        .from("stock_ledger")
        .select(`
          *,
          product:products(name),
          from_location:locations!stock_ledger_from_location_id_fkey(name),
          to_location:locations!stock_ledger_to_location_id_fkey(name)
        `)
        .eq("org_id", currentOrg.id)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (error) throw error;
      return data;
    },
    enabled: !!currentOrg?.id,
  });
}

export function useLowStockItems(limit = 10) {
  const { currentOrg } = useAuth();

  return useQuery({
    queryKey: ["low-stock-items", currentOrg?.id, limit],
    queryFn: async () => {
      if (!currentOrg?.id) return [];
      
      const { data } = await supabase
        .from("products")
        .select(`
          id, 
          name, 
          sku, 
          reorder_level,
          stock_current(total_qty),
          default_location:locations!products_default_location_id_fkey(name)
        `)
        .eq("org_id", currentOrg.id)
        .eq("track_stock", true)
        .not("reorder_level", "is", null);

      // Filter and sort by urgency
      const lowStockItems = (data || [])
        .map(p => ({
          ...p,
          currentQty: p.stock_current?.[0]?.total_qty || 0,
          reorderLevel: p.reorder_level || 0,
          locationName: p.default_location?.name || "Unknown",
        }))
        .filter(p => p.currentQty <= p.reorderLevel)
        .sort((a, b) => (a.currentQty / a.reorderLevel) - (b.currentQty / b.reorderLevel))
        .slice(0, limit);

      return lowStockItems;
    },
    enabled: !!currentOrg?.id,
  });
}

export function useStockByCategory() {
  const { currentOrg } = useAuth();

  return useQuery({
    queryKey: ["stock-by-category", currentOrg?.id],
    queryFn: async () => {
      if (!currentOrg?.id) return [];
      
      const { data: products } = await supabase
        .from("products")
        .select(`
          category:categories(id, name, color),
          stock_current(total_qty)
        `)
        .eq("org_id", currentOrg.id);

      const categoryMap = new Map<string, { name: string; color: string; total: number }>();
      
      products?.forEach(p => {
        if (p.category) {
          const existing = categoryMap.get(p.category.id);
          const qty = p.stock_current?.[0]?.total_qty || 0;
          if (existing) {
            existing.total += qty;
          } else {
            categoryMap.set(p.category.id, {
              name: p.category.name,
              color: p.category.color || "#3B82F6",
              total: qty,
            });
          }
        }
      });

      const categories = Array.from(categoryMap.values());
      const total = categories.reduce((sum, c) => sum + c.total, 0);

      return categories.map(c => ({
        ...c,
        percentage: total > 0 ? Math.round((c.total / total) * 100) : 0,
      }));
    },
    enabled: !!currentOrg?.id,
  });
}
