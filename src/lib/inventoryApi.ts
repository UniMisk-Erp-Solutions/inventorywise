import { getToken, sessionEnded } from "@/lib/session";
import { readAsDataUrl } from "./image";

export type MovementType = "STOCK_IN" | "ISSUE" | "RETURN" | "DAMAGED" | "LOST" | "ADJUSTMENT";
export type StockStatus = "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
/** OUTSIDE has left the office; OFFICE is in use inside it. */
export type IssueType = "OUTSIDE" | "OFFICE" | "PERMANENT";
export type RequestStatus =
  | "PENDING" | "APPROVED" | "REJECTED" | "PARTIALLY_ISSUED" | "ISSUED" | "CLOSED" | "CANCELLED";

export interface InventoryItem {
  parent_id?: string | null;
  parent_name?: string | null;
  /** How many items are kept inside this one. */
  contents_count?: number;
  id: string;
  barcode: string | null;
  notes: string | null;
  /** Changes with every new photo; null when there is none. */
  image_id: string | null;
  name: string;
  category: string | null;
  description: string | null;
  unit: string;
  opening_quantity: number;
  available_quantity: number;
  /** Issued and not back yet. */
  office_quantity: number;
  outside_quantity: number;
  min_stock_level: number;
  storage_location: string | null;
  project: string | null;
  status: "ACTIVE" | "ARCHIVED";
  stock_status: StockStatus;
  created_by_name: string | null;
  created_at: string;
}

export interface InventoryMovement {
  id: string;
  item_id: string;
  item_name: string;
  unit: string;
  movement_type: MovementType;
  issue_type: IssueType | null;
  quantity: number;
  quantity_change: number;
  balance_after: number;
  person_requesting: string | null;
  handled_by: string | null;
  reference: string | null;
  project: string | null;
  department: string | null;
  location: string | null;
  movement_date: string;
  reason: string | null;
  notes: string | null;
  created_by_name: string | null;
}

export interface InventoryRequest {
  id: string;
  item_id: string;
  item_name: string;
  unit: string;
  available_quantity: number;
  issue_type: IssueType;
  issued_by_name: string | null;
  issued_on: string | null;
  requested_by: string;
  requested_by_name: string | null;
  person_requesting: string;
  requested_quantity: number;
  approved_quantity: number | null;
  issued_quantity: number;
  returned_quantity: number;
  quantity_to_issue: number;
  quantity_to_return: number;
  project: string | null;
  department: string | null;
  location: string | null;
  required_date: string | null;
  reason: string | null;
  notes: string | null;
  status: RequestStatus;
  approved_by_name: string | null;
  approval_notes: string | null;
  created_at: string;
}

export interface LocationChange {
  id: string;
  from_location: string | null;
  to_location: string;
  quantity: number;
  change_date: string;
  person_responsible: string;
  reason: string;
  notes: string | null;
  created_by_name: string | null;
}

export interface BarcodeResult {
  item: InventoryItem | null;
  last_movement?: InventoryMovement | null;
  last_location_change?: LocationChange | null;
  approved_requests?: InventoryRequest[];
  out_requests?: InventoryRequest[];
}

export interface InventoryItemDetails extends InventoryItem {
  contents: InventoryItem[];
  totals: Record<"received" | "issued" | "returned" | "damaged" | "lost" | "adjusted", number>;
  requests: InventoryRequest[];
  usage: {
    person_requesting: string | null; project: string | null; department: string | null;
    issued: number; returned: number; last_date: string;
  }[];
  import_source: Record<string, string | number> | null;
  location_changes: LocationChange[];
  out_requests: InventoryRequest[];
  permanent_requests: InventoryRequest[];
}

export interface InventoryDashboard {
  total_items: number;
  low_stock: number;
  out_of_stock: number;
  pending_requests: number;
  available_by_unit: { unit: string; quantity: number }[];
  recent_issues: InventoryMovement[];
  recent_movements: InventoryMovement[];
}

export interface Page<T> {
  rows: T[];
  total: number;
  page: number;
  page_size: number;
}

export type Params = Record<string, string | number | undefined>;

async function send(orgId: string, path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api/inventory${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${getToken() ?? ""}`,
        "X-Org-Id": orgId,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
    });
  } catch {
    throw new Error("The inventory server cannot be reached. Check your connection and try again.");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    if (response.status === 401) sessionEnded();
    throw new Error(body?.error?.message ?? "The inventory server is not available right now.");
  }
  return response;
}

const query = (params: Params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  return search.size ? `?${search}` : "";
};

export const inventoryApi = {
  get: async <T>(orgId: string, path: string, params: Params = {}): Promise<T> =>
    (await send(orgId, path + query(params))).json(),
  write: async <T>(orgId: string, method: "POST" | "PATCH", path: string, body: object = {}): Promise<T> =>
    (await send(orgId, path, { method, body: JSON.stringify(body) })).json(),
  image: async (orgId: string, itemId: string) => readAsDataUrl(await (await send(orgId, `/items/${itemId}/image`)).blob()),
  download: async (orgId: string, report: string, params: Params) => {
    const blob = await (await send(orgId, `/reports/${report}${query(params)}`)).blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `inventory-${report}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  },
};
