import { useRef } from "react";
import { MutateOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import {
  BarcodeResult, inventoryApi, InventoryDashboard, InventoryItem, LocationChange, InventoryItemDetails, InventoryMovement,
  InventoryRequest, Page, Params,
} from "@/lib/inventoryApi";

function useInventoryQuery<T>(path: string, params: Params = {}, enabled = true) {
  const { currentOrg } = useAuth();
  return useQuery({
    queryKey: ["inventory", currentOrg?.id, path, params],
    queryFn: () => inventoryApi.get<T>(currentOrg!.id, path, params),
    enabled: !!currentOrg?.id && enabled,
    retry: 1,
  });
}

function useInventoryPage<T>(path: string, params: Params, enabled = true) {
  const { currentOrg } = useAuth();
  return useQuery({
    queryKey: ["inventory", currentOrg?.id, path, params],
    queryFn: () => inventoryApi.get<Page<T>>(currentOrg!.id, path, params),
    enabled: !!currentOrg?.id && enabled,
    retry: 1,
    // Keep rows visible while paging, but never those of another organisation or item.
    placeholderData: (previous, previousQuery) => {
      const [, orgId, , before] = previousQuery?.queryKey ?? [];
      return orgId === currentOrg?.id && (before as Params)?.item_id === params.item_id ? previous : undefined;
    },
  });
}

/** What the signed-in person may do. The server checks this again on every request. */
export function useInventoryAccess() {
  const { data, isLoading } = useInventoryQuery<{ user_id: string; user_name: string; role: string; permissions: string[] }>("/me");
  return {
    isLoading,
    userId: data?.user_id,
    userName: data?.user_name ?? "",
    role: data?.role,
    can: (permission: string) => data?.permissions.includes(permission) ?? false,
  };
}

export const useInventoryDashboard = () => useInventoryQuery<InventoryDashboard>("/dashboard");
export const useInventoryItems = (params: Params, enabled = true) =>
  useInventoryPage<InventoryItem>("/items", params, enabled);
export const useInventoryFilters = () =>
  useInventoryQuery<{ categories: string[]; locations: string[] }>("/items/filters");
export const useInventoryItem = (id: string) => useInventoryQuery<InventoryItemDetails>(`/items/${id}`, {}, !!id);
export const useInventoryMovements = (params: Params, enabled = true) =>
  useInventoryPage<InventoryMovement>("/movements", params, enabled);
export const useInventoryRequests = (params: Params) => useInventoryPage<InventoryRequest>("/requests", params);

/** A photo never changes under the same image_id, so it is loaded once and not refreshed. */
export function useItemImage(item: Pick<InventoryItem, "id" | "image_id">) {
  const { currentOrg } = useAuth();
  return useQuery({
    queryKey: ["inventory-image", currentOrg?.id, item.image_id],
    queryFn: () => inventoryApi.image(currentOrg!.id, item.id),
    enabled: !!currentOrg?.id && !!item.image_id,
    staleTime: Infinity,
    retry: 1,
  });
}

/** Looks a barcode up fresh on every scan; stock may have changed since the last one. */
export function useBarcodeLookup() {
  const { currentOrg } = useAuth();
  return useMutation({
    mutationFn: (barcode: string) => {
      if (!currentOrg?.id) throw new Error("No organization selected");
      return inventoryApi.get<BarcodeResult>(currentOrg.id, "/items/by-barcode", { barcode });
    },
  });
}

interface Write { method?: "POST" | "PATCH"; path: string; body?: object }

export function useInventoryWrite<T = unknown>(success: string) {
  const queryClient = useQueryClient();
  const { currentOrg } = useAuth();
  // Set at once, unlike isPending, so a second click or Enter in the same instant is ignored.
  const busy = useRef(false);
  const mutation = useMutation({
    mutationFn: ({ method = "POST", path, body }: Write) => {
      if (!currentOrg?.id) throw new Error("No organization selected");
      return inventoryApi.write<T>(currentOrg.id, method, path, body);
    },
    onSuccess: () => { toast.success(success); },
    onError: (error) => { toast.error(error.message); },
    // Also after a failure: the stock shown may be out of date.
    onSettled: () => {
      busy.current = false;
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
    },
  });
  const mutate = (write: Write, options?: MutateOptions<T, Error, Write>) => {
    if (busy.current) return;
    busy.current = true;
    mutation.mutate(write, options);
  };
  return { mutate, isPending: mutation.isPending };
}

/** Loans that still have something to come back. */
export function useOutNow() {
  const issued = useInventoryRequests({ status: "ISSUED", page_size: 100 }).data?.rows ?? [];
  const partly = useInventoryRequests({ status: "PARTIALLY_ISSUED", page_size: 100 }).data?.rows ?? [];
  return [...issued, ...partly].filter((r) => r.quantity_to_return > 0);
}

export interface NamedRow { name: string; items: number; color?: string | null; type?: string | null; code?: string | null; parent?: string | null; capacity?: string | null }
export const useCategories = () => useInventoryQuery<NamedRow[]>("/categories");
export const usePlaces = () => useInventoryQuery<NamedRow[]>("/places");
export const useStockCounts = (enabled: boolean) => useInventoryQuery<{
  id: string; created_at: string; checked: number; differences: number; counted_by: string | null;
}[]>("/counts", {}, enabled);
export const useLocationChanges = (enabled: boolean) =>
  useInventoryQuery<(LocationChange & { item_name: string })[]>("/location-changes", {}, enabled);
