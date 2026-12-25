import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Database } from "@/integrations/supabase/types";

type LocationType = Database["public"]["Enums"]["location_type"];

export interface Location {
  id: string;
  name: string;
  type: LocationType;
  code: string | null;
  barcode_value: string | null;
  capacity: number | null;
  parent_id: string | null;
  org_id: string;
  created_at: string;
  updated_at: string;
  children?: Location[];
  item_count?: number;
}

export function useLocations() {
  const { currentOrg } = useAuth();

  return useQuery({
    queryKey: ["locations", currentOrg?.id],
    queryFn: async () => {
      if (!currentOrg?.id) return [];
      
      const { data, error } = await supabase
        .from("locations")
        .select("*")
        .eq("org_id", currentOrg.id)
        .order("name");

      if (error) throw error;
      
      // Get item counts per location
      const { data: stockData } = await supabase
        .from("stock_by_location")
        .select("location_id, qty")
        .eq("org_id", currentOrg.id);
      
      const countMap = new Map<string, number>();
      stockData?.forEach(s => {
        countMap.set(s.location_id, (countMap.get(s.location_id) || 0) + s.qty);
      });

      const locationsWithCount = (data || []).map(loc => ({
        ...loc,
        item_count: countMap.get(loc.id) || 0,
      }));

      // Build tree structure
      return buildLocationTree(locationsWithCount as Location[]);
    },
    enabled: !!currentOrg?.id,
  });
}

function buildLocationTree(locations: Location[]): Location[] {
  const locationMap = new Map<string, Location>();
  const rootLocations: Location[] = [];

  // First pass: create map
  locations.forEach(loc => {
    locationMap.set(loc.id, { ...loc, children: [] });
  });

  // Second pass: build tree
  locations.forEach(loc => {
    const location = locationMap.get(loc.id)!;
    if (loc.parent_id && locationMap.has(loc.parent_id)) {
      const parent = locationMap.get(loc.parent_id)!;
      parent.children = parent.children || [];
      parent.children.push(location);
    } else {
      rootLocations.push(location);
    }
  });

  return rootLocations;
}

export function useFlatLocations() {
  const { currentOrg } = useAuth();

  return useQuery({
    queryKey: ["locations-flat", currentOrg?.id],
    queryFn: async () => {
      if (!currentOrg?.id) return [];
      
      const { data, error } = await supabase
        .from("locations")
        .select("*")
        .eq("org_id", currentOrg.id)
        .order("name");

      if (error) throw error;
      return data as Location[];
    },
    enabled: !!currentOrg?.id,
  });
}

export function useCreateLocation() {
  const queryClient = useQueryClient();
  const { currentOrg } = useAuth();

  return useMutation({
    mutationFn: async (location: { name: string; type: LocationType; code?: string; parent_id?: string; capacity?: number }) => {
      if (!currentOrg?.id) throw new Error("No organization selected");
      
      const { data, error } = await supabase
        .from("locations")
        .insert({ ...location, org_id: currentOrg.id })
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["locations"] });
      queryClient.invalidateQueries({ queryKey: ["locations-flat"] });
      toast.success("Location created successfully");
    },
    onError: (error) => {
      toast.error("Failed to create location: " + error.message);
    },
  });
}

export function useUpdateLocation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...updates }: { id: string; name?: string; type?: LocationType; code?: string; parent_id?: string | null; capacity?: number | null }) => {
      const { data, error } = await supabase
        .from("locations")
        .update(updates)
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["locations"] });
      queryClient.invalidateQueries({ queryKey: ["locations-flat"] });
      toast.success("Location updated successfully");
    },
    onError: (error) => {
      toast.error("Failed to update location: " + error.message);
    },
  });
}

export function useDeleteLocation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (locationId: string) => {
      const { error } = await supabase
        .from("locations")
        .delete()
        .eq("id", locationId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["locations"] });
      queryClient.invalidateQueries({ queryKey: ["locations-flat"] });
      toast.success("Location deleted successfully");
    },
    onError: (error) => {
      toast.error("Failed to delete location: " + error.message);
    },
  });
}
