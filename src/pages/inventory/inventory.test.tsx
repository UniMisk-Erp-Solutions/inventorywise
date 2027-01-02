import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import InventoryItemDetail from "./InventoryItemDetail";
import InventoryItems from "./InventoryItems";
import InventoryOverview from "./InventoryOverview";
import InventoryRequests from "./InventoryRequests";

const api = vi.hoisted(() => ({ get: vi.fn(), write: vi.fn(), download: vi.fn() }));
vi.mock("@/lib/inventoryApi", () => ({ inventoryApi: api }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentOrg: { id: "org" } }) }));

const ADMIN = ["items.view", "items.manage", "movements.view", "stock.receive", "stock.issue", "stock.return", "stock.writeoff",
  "stock.adjust", "stock.move", "requests.create", "requests.view_all", "requests.approve", "reports.view"];
const VIEWER = ["items.view", "movements.view", "requests.view_all"];

const item = (over: object = {}) => ({
  id: "i1", name: "Sunmica strip", category: "Laminate", description: null, unit: "metre", opening_quantity: 10,
  available_quantity: 10, office_quantity: 0, outside_quantity: 0, min_stock_level: 5, storage_location: "Rack 1", project: null, status: "ACTIVE",
  stock_status: "IN_STOCK", created_by_name: "Admin", created_at: "2026-01-01", ...over,
});
const request = (over: object = {}) => ({
  id: "r1", item_id: "i1", item_name: "Sunmica strip", unit: "metre", available_quantity: 3, issue_type: "OUTSIDE", issued_by_name: null, issued_on: null, requested_by: "u2",
  requested_by_name: "Asha", person_requesting: "Asha", requested_quantity: 8, approved_quantity: 8, issued_quantity: 0,
  returned_quantity: 0, quantity_to_issue: 8, quantity_to_return: 0, project: "Expo", department: null, location: null,
  required_date: null, reason: null, notes: null, status: "APPROVED", approved_by_name: null, approval_notes: null,
  created_at: "2026-01-01", ...over,
});
const page = (rows: object[]) => ({ rows, total: rows.length, page: 1, page_size: 25 });

/** Answers per path; a function may throw or return a promise. */
function serve(paths: Record<string, unknown>, permissions = ADMIN) {
  const all: Record<string, unknown> = {
    "/me": { user_id: "u1", user_name: "Admin", role: "x", permissions },
    "/items/filters": { categories: [], locations: [] },
    "/movements": page([]),
    ...paths,
  };
  api.get.mockImplementation(async (_org: string, path: string) => {
    const answer = all[path];
    return typeof answer === "function" ? answer() : answer;
  });
}

function show(path: string) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/inventory" element={<InventoryOverview />} />
          <Route path="/inventory/items" element={<InventoryItems />} />
          <Route path="/inventory/items/:id" element={<InventoryItemDetail />} />
          <Route path="/inventory/requests" element={<InventoryRequests />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => { vi.resetAllMocks(); });

it("shows a loading state", async () => {
  serve({ "/items": () => new Promise(() => undefined) });
  show("/inventory/items");
  expect(await screen.findByRole("status", { name: "Loading" })).toBeInTheDocument();
});

it("shows an error and recovers on retry", async () => {
  let fail = true;
  serve({ "/items": () => { if (fail) throw new Error("Server is down"); return page([item()]); } });
  show("/inventory/items");
  expect(await screen.findByText("Server is down")).toBeInTheDocument();
  fail = false;
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Sunmica strip")).toBeInTheDocument();
});

it("shows an empty state, and a different one when filters match nothing", async () => {
  serve({ "/items": page([]) });
  show("/inventory/items");
  expect(await screen.findByText(/Add your first item/)).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Search items"), "zzz");
  expect(await screen.findByText("No items match these filters.")).toBeInTheDocument();
});

it("marks low and out of stock items", async () => {
  serve({ "/items": page([
    item({ id: "a", name: "Cable", stock_status: "LOW_STOCK", available_quantity: 2 }),
    item({ id: "b", name: "Panel", stock_status: "OUT_OF_STOCK", available_quantity: 0 }),
  ]) });
  show("/inventory/items");
  const row = async (name: string) => within((await screen.findByText(name)).closest<HTMLElement>(".row")!);
  expect((await row("Cable")).getByText("Low stock")).toBeInTheDocument();
  expect((await row("Cable")).getByText("2 metre")).toBeInTheDocument();
  expect((await row("Panel")).getByText("Out of stock")).toBeInTheDocument();
});

it("opens the items of one location from its link", async () => {
  serve({ "/items": page([]) });
  show("/inventory/items?location=Rack%201");
  await waitFor(() => expect(api.get).toHaveBeenCalledWith("org", "/items", expect.objectContaining({ location: "Rack 1" })));
});

it("sets one location for the ticked items", async () => {
  serve({ "/items": page([item(), item({ id: "i2", name: "Cable" })]), "/places": [] });
  api.write.mockResolvedValue({ moved: 2 });
  show("/inventory/items");
  await userEvent.click(await screen.findByRole("button", { name: "Select all shown" }));
  await userEvent.click(screen.getByRole("button", { name: "Set location 2" }));
  const dialog = within(await screen.findByRole("dialog"));
  await userEvent.type(dialog.getByLabelText(/New location/), "Rack 2");
  await userEvent.type(dialog.getByLabelText(/Reason/), "Tidying");
  await userEvent.click(dialog.getByRole("button", { name: "Set location for 2 items" }));
  await waitFor(() => expect(api.write).toHaveBeenCalledWith("org", "POST", "/items/location",
    { item_ids: ["i1", "i2"], to_location: "Rack 2", reason: "Tidying", person_responsible: "Admin" }));
});

it("adds stock with the + button, only after Add", async () => {
  serve({ "/items": page([item()]) });
  api.write.mockResolvedValue({});
  show("/inventory/items");
  const plus = await screen.findByRole("button", { name: "Add one Sunmica strip" });
  await userEvent.click(plus);
  await userEvent.click(plus);
  await userEvent.click(plus);
  expect(api.write).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  await waitFor(() => expect(api.write).toHaveBeenCalledWith("org", "POST", "/movements",
    expect.objectContaining({ movement_type: "STOCK_IN", item_id: "i1", quantity: 3 })));
});

it("changes the location from the Edit item form", async () => {
  serve({ "/places": [], "/items/i1": {
    ...item({ storage_location: "A1" }), totals: { received: 0, issued: 0, returned: 0, damaged: 0, lost: 0, adjusted: 0 },
    usage: [], requests: [], location_changes: [], out_requests: [],
  } });
  api.write.mockResolvedValue(item());
  show("/inventory/items/i1");
  await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
  const dialog = within(await screen.findByRole("dialog"));
  const place = dialog.getByLabelText("Storage location");
  expect(place).toHaveValue("A1");
  await userEvent.clear(place);
  await userEvent.type(place, "B3");
  await userEvent.click(dialog.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(api.write).toHaveBeenCalledWith("org", "POST", "/items/location",
    { item_ids: ["i1"], to_location: "B3", reason: "Changed in Edit item", person_responsible: "Admin" }));
});

it("shows the description beside the name in the list", async () => {
  serve({ "/items": page([item({ description: "8GB RAM\n128GB SSD" })]) });
  show("/inventory/items");
  expect(await screen.findByText("· 8GB RAM, 128GB SSD")).toBeInTheDocument();
});

it("adds a thing inside a box", async () => {
  serve({ "/places": [], "/items/i1": {
    ...item({ name: "White box" }), totals: { received: 0, issued: 0, returned: 0, damaged: 0, lost: 0, adjusted: 0 },
    usage: [], requests: [], location_changes: [], out_requests: [], contents: [],
  } });
  api.write.mockResolvedValue({});
  show("/inventory/items/i1");
  await userEvent.click(await screen.findByRole("button", { name: "Add inside" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.queryByLabelText("Storage location")).not.toBeInTheDocument();
  await userEvent.type(dialog.getByLabelText(/Item name/), "Screws");
  await userEvent.click(dialog.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(api.write).toHaveBeenCalledWith("org", "POST", "/items",
    expect.objectContaining({ name: "Screws", unit: "piece", opening_quantity: 0, parent_id: "i1" })));
});

it("opens the stock filter from a dashboard link", async () => {
  serve({ "/items": page([]) });
  show("/inventory/items?stock=LOW_STOCK");
  await waitFor(() => expect(api.get).toHaveBeenCalledWith("org", "/items", expect.objectContaining({ stock_status: "LOW_STOCK" })));
});

it("shows dashboard totals per unit", async () => {
  serve({ "/dashboard": { total_items: 12, low_stock: 3, out_of_stock: 1, pending_requests: 4,
    available_by_unit: [{ unit: "metre", quantity: 25.5 }], recent_issues: [], recent_movements: [] } });
  show("/inventory");
  expect(await screen.findByText("25.5")).toBeInTheDocument();
  expect(screen.getByText("12")).toBeInTheDocument();
  expect(await screen.findByText("Nothing has been issued yet.")).toBeInTheDocument();
});

it("blocks issuing more than is available, and asks before issuing", async () => {
  serve({ "/requests": page([request()]) });
  api.write.mockResolvedValue({});
  show("/inventory/requests");
  await userEvent.click(await screen.findByRole("button", { name: "Give" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("3 metre")).toBeInTheDocument();
  expect(within(dialog).getByText("Not enough stock")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Issue" })).toBeDisabled();

  const amount = within(dialog).getByLabelText(/Quantity/);
  await userEvent.clear(amount);
  await userEvent.type(amount, "2");
  await userEvent.click(within(dialog).getByRole("button", { name: "Issue" }));
  expect(api.write).not.toHaveBeenCalled();
  await userEvent.click(await screen.findByRole("button", { name: "Yes, issue" }));
  await waitFor(() => expect(api.write).toHaveBeenCalledWith("org", "POST", "/requests/r1/issue", expect.objectContaining({ quantity: 2 })));
});

it("requires a reason and confirmation for lost stock", async () => {
  const totals = { received: 0, issued: 0, returned: 0, damaged: 0, lost: 0, adjusted: 0 };
  serve({ "/items/i1": { ...item(), totals, requests: [], usage: [], import_source: null, location_changes: [], out_requests: [] } });
  api.write.mockResolvedValue({});
  show("/inventory/items/i1");
  await userEvent.click(await screen.findByRole("button", { name: "Lost" }));
  const dialog = await screen.findByRole("dialog");
  await userEvent.type(within(dialog).getByLabelText(/Quantity/), "4");
  expect(within(dialog).getByText("6 metre")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Write off" })).toBeDisabled();
  await userEvent.type(within(dialog).getByLabelText(/Reason/), "Missing after event");
  await userEvent.click(within(dialog).getByRole("button", { name: "Write off" }));
  expect(api.write).not.toHaveBeenCalled();
  await userEvent.click(await screen.findByRole("button", { name: "Yes, write off" }));
  await waitFor(() => expect(api.write).toHaveBeenCalledWith("org", "POST", "/movements",
    expect.objectContaining({ movement_type: "LOST", quantity: 4, reason: "Missing after event" })));
});

it("gives a viewer no way to change anything", async () => {
  serve({ "/requests": page([request(), request({ id: "r2", status: "PENDING" })]) }, VIEWER);
  show("/inventory/requests");
  expect(await screen.findAllByText("Asha")).toHaveLength(2);
  await waitFor(() => expect(api.get).toHaveBeenCalledWith("org", "/me", {}));
  for (const name of ["New request", "Review", "Issue", "Cancel"]) {
    expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  }
});

it("picks a searched item with Enter and sends the request", async () => {
  serve({ "/requests": page([]), "/items": page([item()]) });
  api.write.mockResolvedValue({});
  show("/inventory/requests");
  await userEvent.click(await screen.findByRole("button", { name: "New request" }));
  await userEvent.click(await screen.findByRole("combobox", { name: "Item" }));
  await userEvent.type(await screen.findByPlaceholderText("Search items..."), "sun");
  await screen.findByRole("option", { name: /Sunmica strip/ });
  await userEvent.keyboard("{Enter}");
  await userEvent.type(await screen.findByLabelText("Quantity (metre) *"), "2.5");
  expect(screen.getByLabelText(/Person requesting/)).toHaveValue("");
  await userEvent.type(screen.getByLabelText(/Person requesting/), "Preet");
  await userEvent.click(screen.getByRole("button", { name: "Send request" }));
  await waitFor(() => expect(api.write).toHaveBeenCalledWith("org", "POST", "/requests",
    expect.objectContaining({ item_id: "i1", requested_quantity: 2.5, person_requesting: "Preet" })));
});

it("offers Return only for stock someone has", async () => {
  const detail = (out: object[]) => ({
    ...item(), totals: { received: 0, issued: 0, returned: 0, damaged: 0, lost: 0, adjusted: 0 },
    usage: [], requests: [], location_changes: [], out_requests: out,
  });
  serve({ "/items/i1": detail([]) });
  show("/inventory/items/i1");
  expect(await screen.findByRole("button", { name: "Damaged" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Return" })).toBeDisabled();
});

it("checks in new stock from the item page", async () => {
  serve({ "/items/i1": {
    ...item(), totals: { received: 0, issued: 0, returned: 0, damaged: 0, lost: 0, adjusted: 0 },
    usage: [], requests: [], location_changes: [], out_requests: [],
  } });
  api.write.mockResolvedValue({});
  show("/inventory/items/i1");
  await userEvent.click(await screen.findByRole("button", { name: "Check in" }));
  const dialog = within(await screen.findByRole("dialog"));
  await userEvent.type(dialog.getByLabelText(/Quantity/), "4");
  await userEvent.click(dialog.getByRole("button", { name: /stock|check in/i }));
  const confirm = screen.queryByRole("button", { name: /^Yes/ });
  if (confirm) await userEvent.click(confirm);
  await waitFor(() => expect(api.write).toHaveBeenCalledWith("org", "POST", "/movements",
    expect.objectContaining({ item_id: "i1", movement_type: "STOCK_IN", quantity: 4 })));
});
