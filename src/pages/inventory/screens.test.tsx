import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { AppLayout } from "@/components/layout/AppSidebar";
import BulkStock from "./BulkStock";
import Holding from "./Holding";
import { Categories, Locations } from "./NamedLists";
import StockCount from "./StockCount";

const api = vi.hoisted(() => ({ get: vi.fn(), write: vi.fn(), download: vi.fn() }));
vi.mock("@/lib/inventoryApi", () => ({ inventoryApi: api }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/useMasterAdmin", () => ({ useMasterAdmin: () => ({ data: false }) }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ currentOrg: { id: "org", name: "Demo" }, organizations: [{ id: "org", name: "Demo" }] }),
}));

const page = (rows: object[]) => ({ rows, total: rows.length, page: 1, page_size: 100 });
const loan = { id: "r1", item_id: "i1", item_name: "Cable", unit: "piece", person_requesting: "Yash", quantity_to_return: 2,
  issue_type: "OFFICE", location: "2nd room", issued_by_name: "Admin" };
const answers: Record<string, unknown> = {
  "/me": { role: "org_admin", permissions: ["items.manage", "movements.view", "stock.receive", "stock.issue", "stock.return", "stock.adjust", "requests.approve"] },
  "/dashboard": { pending_requests: 3 },
  "/categories": [{ name: "Computer", color: "#1d4ed8", items: 4 }, { name: "Empty", items: 0 }],
  "/places": [{ name: "Rack 1", type: "Rack", code: "R1", items: 2 }],
  "/counts": [],
  "/items/filters": { categories: [], locations: ["Rack 1"] },
  "/items": page([{ id: "i1", name: "Cable", unit: "piece", available_quantity: 8, storage_location: "Rack 1", image_id: null }]),
};

function show(path: string) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <AppLayout>
          <Routes>
            <Route path="/inventory/holding" element={<Holding />} />
            <Route path="/inventory/categories" element={<Categories />} />
            <Route path="/inventory/locations" element={<Locations />} />
            <Route path="/inventory/count" element={<StockCount />} />
            <Route path="/inventory/bulk/:mode" element={<BulkStock />} />
          </Routes>
        </AppLayout>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  api.get.mockImplementation(async (_org: string, path: string, params: { status?: string }) =>
    path === "/requests" ? page(params.status === "ISSUED" ? [loan] : []) : answers[path]);
  api.write.mockResolvedValue({});
});

it("shows who has what, with the menu counts", async () => {
  show("/inventory/holding");
  expect(await screen.findByText("Yash")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Who has what\s*1/ })).toHaveClass("on");
  expect(await screen.findByRole("link", { name: /Requests\s*3/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Return" })).toBeInTheDocument();
});

it("deletes only a category no item uses", async () => {
  show("/inventory/categories");
  await screen.findByText("4 items");
  const [used, unused] = screen.getAllByRole("button", { name: "Delete" });
  expect(used).toBeDisabled();
  await userEvent.click(unused);
  await userEvent.click(await screen.findByRole("button", { name: "Yes, delete" }));
  expect(api.write).toHaveBeenCalledWith("org", "POST", "/categories/delete", { name: "Empty" });
});

it("links a location to its items", async () => {
  show("/inventory/locations");
  expect(await screen.findByRole("link", { name: "View items" })).toHaveAttribute("href", "/inventory/items?location=Rack%201");
});

it("renames a location", async () => {
  show("/inventory/locations");
  await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
  await userEvent.clear(screen.getByLabelText("Name"));
  await userEvent.type(screen.getByLabelText("Name"), "Rack 9");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(api.write).toHaveBeenCalledWith("org", "POST", "/places", expect.objectContaining({ old: "Rack 1", name: "Rack 9", type: "Rack" }));
});

it("saves a stock count after asking", async () => {
  show("/inventory/count");
  await userEvent.type(await screen.findByLabelText("Counted Cable"), "5");
  await userEvent.click(screen.getByRole("button", { name: "Check differences" }));
  await userEvent.click(await screen.findByRole("button", { name: "Yes, save the count" }));
  expect(api.write).toHaveBeenCalledWith("org", "POST", "/counts", { lines: [{ item_id: "i1", counted: 5 }] });
});

it("opens the many-item screen", async () => {
  show("/inventory/bulk/out");
  expect(await screen.findByRole("heading", { name: "Check out many items" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Check and save all" })).toBeDisabled();
});
