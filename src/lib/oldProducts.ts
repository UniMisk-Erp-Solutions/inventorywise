import { supabase } from "@/integrations/supabase/client";

/** A product of the old pages, in the shape the register copies. */
export interface OldProduct {
  source_id: string; name: string; sku: string | null; barcode: string | null; category: string | null;
  unit: string | null; quantity: number; min_stock_level: number; storage_location: string | null;
  cost_price: number | null; selling_price: number | null; notes: string | null;
}

export interface OldRow {
  id: string; name: string; sku: string | null; barcode_value: string | null; unit: string | null;
  cost_price: number | null; selling_price: number | null; reorder_level: number | null;
  categories: { name: string } | null;
  default_location: { name: string } | null;
  stock_current: { total_qty: number } | { total_qty: number }[] | null;
  stock_by_location: { qty: number; locations: { name: string } | null }[] | null;
}

/** The register keeps an item in one place: the one holding the most. A split is written in the notes. */
export function toOldProduct(row: OldRow): OldProduct {
  const current = Array.isArray(row.stock_current) ? row.stock_current[0] : row.stock_current;
  const places = (row.stock_by_location ?? []).filter((place) => place.qty > 0 && place.locations)
    .sort((a, b) => b.qty - a.qty);
  return {
    source_id: row.id, name: row.name, sku: row.sku, barcode: row.barcode_value,
    category: row.categories?.name ?? null, unit: row.unit === "pcs" ? "piece" : row.unit,
    quantity: current?.total_qty ?? 0, min_stock_level: row.reorder_level ?? 0,
    storage_location: places[0]?.locations?.name ?? row.default_location?.name ?? null,
    cost_price: row.cost_price, selling_price: row.selling_price,
    notes: places.length > 1
      ? `Was kept in several places: ${places.map((place) => `${place.locations!.name} ${place.qty}`).join(", ")}`
      : null,
  };
}

/** Reads only. The signed-in person sees exactly what the old Products page shows them. */
export async function readOldProducts(orgId: string): Promise<OldProduct[]> {
  const rows: OldRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("products")
      .select(`id, name, sku, barcode_value, unit, cost_price, selling_price, reorder_level,
        categories(name), default_location:locations!default_location_id(name),
        stock_current(total_qty), stock_by_location(qty, locations(name))`)
      .eq("org_id", orgId).order("id").range(from, from + 999);
    if (error) throw new Error(`The old products could not be read: ${error.message}`);
    rows.push(...(data as unknown as OldRow[]));
    if (data.length < 1000) return rows.map(toOldProduct);
  }
}
