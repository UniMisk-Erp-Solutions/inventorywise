import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Database } from "@/integrations/supabase/types";

type TxType = Database["public"]["Enums"]["tx_type"];

export interface StockTransaction {
  id: string;
  tx_type: TxType;
  product_id: string;
  qty: number;
  from_location_id: string | null;
  to_location_id: string | null;
  notes: string | null;
  reference_type: string | null;
  reference_id: string | null;
  created_by: string | null;
  created_at: string;
  org_id: string;
  product?: { id: string; name: string; sku: string | null } | null;
  from_location?: { id: string; name: string } | null;
  to_location?: { id: string; name: string } | null;
}

export function useStockLedger(limit = 50) {
  const { currentOrg } = useAuth();

  return useQuery({
    queryKey: ["stock-ledger", currentOrg?.id, limit],
    queryFn: async () => {
      if (!currentOrg?.id) return [];
      
      const { data, error } = await supabase
        .from("stock_ledger")
        .select(`
          *,
          product:products(id, name, sku),
          from_location:locations!stock_ledger_from_location_id_fkey(id, name),
          to_location:locations!stock_ledger_to_location_id_fkey(id, name)
        `)
        .eq("org_id", currentOrg.id)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (error) throw error;
      return data as StockTransaction[];
    },
    enabled: !!currentOrg?.id,
  });
}

export function useCreateStockTransaction() {
  const queryClient = useQueryClient();
  const { currentOrg, user } = useAuth();

  return useMutation({
    mutationFn: async (transaction: {
      tx_type: TxType;
      product_id: string;
      qty: number;
      from_location_id?: string;
      to_location_id?: string;
      notes?: string;
    }) => {
      if (!currentOrg?.id) throw new Error("No organization selected");
      
      // Insert ledger entry
      const { data: ledgerEntry, error: ledgerError } = await supabase
        .from("stock_ledger")
        .insert({
          ...transaction,
          org_id: currentOrg.id,
          created_by: user?.id,
        })
        .select()
        .single();

      if (ledgerError) throw ledgerError;

      // Update stock_current
      const { data: currentStock } = await supabase
        .from("stock_current")
        .select("total_qty")
        .eq("org_id", currentOrg.id)
        .eq("product_id", transaction.product_id)
        .single();

      const qtyChange = transaction.tx_type === "CHECK_IN" || transaction.tx_type === "RETURN_IN" 
        ? transaction.qty 
        : -transaction.qty;

      if (currentStock) {
        await supabase
          .from("stock_current")
          .update({ total_qty: currentStock.total_qty + qtyChange })
          .eq("org_id", currentOrg.id)
          .eq("product_id", transaction.product_id);
      } else {
        await supabase
          .from("stock_current")
          .insert({
            org_id: currentOrg.id,
            product_id: transaction.product_id,
            total_qty: qtyChange,
          });
      }

      // Update stock_by_location for check-in
      if (transaction.to_location_id && (transaction.tx_type === "CHECK_IN" || transaction.tx_type === "TRANSFER")) {
        const { data: locationStock } = await supabase
          .from("stock_by_location")
          .select("qty")
          .eq("org_id", currentOrg.id)
          .eq("product_id", transaction.product_id)
          .eq("location_id", transaction.to_location_id)
          .single();

        if (locationStock) {
          await supabase
            .from("stock_by_location")
            .update({ qty: locationStock.qty + transaction.qty })
            .eq("org_id", currentOrg.id)
            .eq("product_id", transaction.product_id)
            .eq("location_id", transaction.to_location_id);
        } else {
          await supabase
            .from("stock_by_location")
            .insert({
              org_id: currentOrg.id,
              product_id: transaction.product_id,
              location_id: transaction.to_location_id,
              qty: transaction.qty,
            });
        }
      }

      // Update stock_by_location for check-out/transfer
      if (transaction.from_location_id && (transaction.tx_type === "CHECK_OUT" || transaction.tx_type === "TRANSFER")) {
        const { data: locationStock } = await supabase
          .from("stock_by_location")
          .select("qty")
          .eq("org_id", currentOrg.id)
          .eq("product_id", transaction.product_id)
          .eq("location_id", transaction.from_location_id)
          .single();

        if (locationStock) {
          await supabase
            .from("stock_by_location")
            .update({ qty: Math.max(0, locationStock.qty - transaction.qty) })
            .eq("org_id", currentOrg.id)
            .eq("product_id", transaction.product_id)
            .eq("location_id", transaction.from_location_id);
        }
      }

      return ledgerEntry;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["stock-ledger"] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["locations"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      toast.success(`Stock ${variables.tx_type.toLowerCase().replace("_", " ")} completed`);
    },
    onError: (error) => {
      toast.error("Failed to process transaction: " + error.message);
    },
  });
}
