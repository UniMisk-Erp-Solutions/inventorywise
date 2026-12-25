import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

export interface Audit {
  id: string;
  status: string;
  location_id: string | null;
  location?: { id: string; name: string } | null;
  created_by: string | null;
  created_at: string;
  completed_at: string | null;
  org_id: string;
  items?: AuditItem[];
  expected_count?: number;
  counted_count?: number;
  discrepancy_count?: number;
}

export interface AuditItem {
  id: string;
  audit_id: string;
  product_id: string;
  product?: { id: string; name: string; sku: string | null } | null;
  expected_qty: number;
  counted_qty: number | null;
  org_id: string;
}

export function useAudits() {
  const { currentOrg } = useAuth();

  return useQuery({
    queryKey: ["audits", currentOrg?.id],
    queryFn: async () => {
      if (!currentOrg?.id) return [];
      
      const { data, error } = await supabase
        .from("stock_audits")
        .select(`
          *,
          location:locations(id, name),
          items:stock_audit_items(id, expected_qty, counted_qty)
        `)
        .eq("org_id", currentOrg.id)
        .order("created_at", { ascending: false });

      if (error) throw error;
      
      return (data || []).map(audit => {
        const items = audit.items || [];
        const expectedCount = items.length;
        const countedCount = items.filter(i => i.counted_qty !== null).length;
        const discrepancies = items.filter(i => i.counted_qty !== null && i.counted_qty !== i.expected_qty).length;
        
        return {
          ...audit,
          expected_count: expectedCount,
          counted_count: countedCount,
          discrepancy_count: discrepancies,
        };
      }) as Audit[];
    },
    enabled: !!currentOrg?.id,
  });
}

export function useCreateAudit() {
  const queryClient = useQueryClient();
  const { currentOrg, user } = useAuth();

  return useMutation({
    mutationFn: async (audit: { location_id?: string }) => {
      if (!currentOrg?.id) throw new Error("No organization selected");
      
      // Create audit
      const { data: newAudit, error: auditError } = await supabase
        .from("stock_audits")
        .insert({
          org_id: currentOrg.id,
          created_by: user?.id,
          location_id: audit.location_id,
          status: "pending",
        })
        .select()
        .single();

      if (auditError) throw auditError;

      // Get products to audit (from specific location or all)
      let query = supabase
        .from("stock_by_location")
        .select("product_id, qty, location_id")
        .eq("org_id", currentOrg.id);

      if (audit.location_id) {
        query = query.eq("location_id", audit.location_id);
      }

      const { data: stocks } = await query;

      if (stocks && stocks.length > 0) {
        const auditItems = stocks.map(s => ({
          audit_id: newAudit.id,
          org_id: currentOrg.id,
          product_id: s.product_id,
          expected_qty: s.qty,
        }));

        await supabase.from("stock_audit_items").insert(auditItems);
      }

      return newAudit;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["audits"] });
      toast.success("Audit created successfully");
    },
    onError: (error) => {
      toast.error("Failed to create audit: " + error.message);
    },
  });
}

export function useUpdateAuditItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, counted_qty }: { id: string; counted_qty: number }) => {
      const { error } = await supabase
        .from("stock_audit_items")
        .update({ counted_qty })
        .eq("id", id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["audits"] });
    },
    onError: (error) => {
      toast.error("Failed to update count: " + error.message);
    },
  });
}

export function useCompleteAudit() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (auditId: string) => {
      const { error } = await supabase
        .from("stock_audits")
        .update({ status: "completed", completed_at: new Date().toISOString() })
        .eq("id", auditId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["audits"] });
      toast.success("Audit completed");
    },
    onError: (error) => {
      toast.error("Failed to complete audit: " + error.message);
    },
  });
}
