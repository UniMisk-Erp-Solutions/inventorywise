import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

export interface Transfer {
  id: string;
  tx_type: string;
  product_id: string;
  product?: { id: string; name: string; sku: string | null } | null;
  qty: number;
  from_location_id: string | null;
  from_location?: { id: string; name: string } | null;
  to_location_id: string | null;
  to_location?: { id: string; name: string } | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  org_id: string;
}

export function useTransfers() {
  const { currentOrg } = useAuth();

  return useQuery({
    queryKey: ["transfers", currentOrg?.id],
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
        .eq("tx_type", "TRANSFER")
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data as Transfer[];
    },
    enabled: !!currentOrg?.id,
  });
}

export function useCreateTransfer() {
  const queryClient = useQueryClient();
  const { currentOrg, user } = useAuth();

  return useMutation({
    mutationFn: async (transfer: {
      product_id: string;
      qty: number;
      from_location_id: string;
      to_location_id: string;
      notes?: string;
    }) => {
      if (!currentOrg?.id) throw new Error("No organization selected");
      
      // Create ledger entry for transfer
      const { data: ledgerEntry, error: ledgerError } = await supabase
        .from("stock_ledger")
        .insert({
          tx_type: "TRANSFER",
          product_id: transfer.product_id,
          qty: transfer.qty,
          from_location_id: transfer.from_location_id,
          to_location_id: transfer.to_location_id,
          notes: transfer.notes,
          org_id: currentOrg.id,
          created_by: user?.id,
        })
        .select()
        .single();

      if (ledgerError) throw ledgerError;

      // Update from_location stock
      const { data: fromStock } = await supabase
        .from("stock_by_location")
        .select("qty")
        .eq("org_id", currentOrg.id)
        .eq("product_id", transfer.product_id)
        .eq("location_id", transfer.from_location_id)
        .single();

      if (fromStock) {
        await supabase
          .from("stock_by_location")
          .update({ qty: Math.max(0, fromStock.qty - transfer.qty) })
          .eq("org_id", currentOrg.id)
          .eq("product_id", transfer.product_id)
          .eq("location_id", transfer.from_location_id);
      }

      // Update to_location stock
      const { data: toStock } = await supabase
        .from("stock_by_location")
        .select("qty")
        .eq("org_id", currentOrg.id)
        .eq("product_id", transfer.product_id)
        .eq("location_id", transfer.to_location_id)
        .single();

      if (toStock) {
        await supabase
          .from("stock_by_location")
          .update({ qty: toStock.qty + transfer.qty })
          .eq("org_id", currentOrg.id)
          .eq("product_id", transfer.product_id)
          .eq("location_id", transfer.to_location_id);
      } else {
        await supabase
          .from("stock_by_location")
          .insert({
            org_id: currentOrg.id,
            product_id: transfer.product_id,
            location_id: transfer.to_location_id,
            qty: transfer.qty,
          });
      }

      return ledgerEntry;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["transfers"] });
      queryClient.invalidateQueries({ queryKey: ["stock-ledger"] });
      queryClient.invalidateQueries({ queryKey: ["locations"] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
      toast.success("Transfer completed successfully");
    },
    onError: (error) => {
      toast.error("Failed to create transfer: " + error.message);
    },
  });
}
