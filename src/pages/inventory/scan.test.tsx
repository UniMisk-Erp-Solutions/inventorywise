import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ScanProvider } from "@/components/inventory/ScanProvider";
import { shrinkImage } from "@/lib/image";
import InventoryItems from "./InventoryItems";
import InventoryScan from "./InventoryScan";

const api = vi.hoisted(() => ({ get: vi.fn(), write: vi.fn(), image: vi.fn() }));
vi.mock("@/lib/inventoryApi", () => ({ inventoryApi: api }));
vi.mock("@/lib/image", () => ({ shrinkImage: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentOrg: { id: "org" } }) }));

const ADMIN = ["items.view", "items.manage", "movements.view", "stock.receive", "stock.issue", "stock.return", "stock.move", "requests.create", "requests.approve"];
const MANAGER = ["items.view", "movements.view", "stock.issue", "stock.return", "requests.create", "requests.approve"];
const STAFF = ["items.view", "requests.create"];
const VIEWER = ["items.view", "movements.view"];
const CODE = "0890123456789";

const item = {
  id: "i1", barcode: CODE, name: "Sunmica strip", category: "Laminate", description: null, notes: null, unit: "metre",
  opening_quantity: 10, available_quantity: 10, office_quantity: 0, outside_quantity: 0, min_stock_level: 5, storage_location: "Rack 1", project: null,
  status: "ACTIVE", stock_status: "IN_STOCK", created_by_name: "Admin", created_at: "2026-01-01",
};
const found = { item, last_movement: null, last_location_change: null, approved_requests: [] };

const deleted = vi.fn();
const submitted = vi.fn();
/** A page that knows nothing about scanning. */
function OtherPage() {
  const [text, setText] = useState("");
  return (
    <form onSubmit={(e) => { e.preventDefault(); submitted(); }}>
      <input aria-label="Note" value={text} onChange={(e) => setText(e.target.value)} />
      <button type="button" onClick={deleted}>Delete</button>
      <button type="submit">Save page</button>
    </form>
  );
}

function show(answer: unknown = found, permissions = ADMIN, path = "/inventory/scan") {
  api.get.mockImplementation(async (_org: string, path: string) => {
    if (path === "/me") return { user_id: "u", user_name: "Ravi", role: "x", permissions };
    if (path === "/items/filters") return { categories: [], locations: ["Rack 1"] };
    if (path === "/places") return [];
    if (path === "/items") return { rows: [item], total: 1, page: 1, page_size: 25 };
    return typeof answer === "function" ? answer() : answer;
  });
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[path]}>
    <ScanProvider>
      <Link to="/other">Go elsewhere</Link>
      <Routes>
        <Route path="/inventory/scan" element={<InventoryScan />} />
        <Route path="/inventory/items" element={<InventoryItems />} />
        <Route path="/other" element={<OtherPage />} />
        <Route path="/auth" element={<input aria-label="Email" />} />
      </Routes>
    </ScanProvider>
  </MemoryRouter></QueryClientProvider>);
}
const field = () => screen.getByLabelText("Scan barcode") as HTMLInputElement;
const lookups = () => api.get.mock.calls.filter(([, path]) => path === "/items/by-barcode");
const button = (name: string | RegExp) => screen.findByRole("button", { name });

/** What a keyboard-wedge scanner does: all keys in one burst, then Enter, into whatever has focus. */
function burst(code = CODE) {
  act(() => {
    for (const key of code) {
      const target = document.activeElement as HTMLInputElement;
      fireEvent.keyDown(target, { key });
      if (target instanceof HTMLInputElement && !target.readOnly) {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(target, target.value + key);
        fireEvent(target, new Event("input", { bubbles: true }));
      }
    }
    const target = document.activeElement as HTMLElement;
    const go = fireEvent.keyDown(target, { key: "Enter" });
    if (!go) return;
    if (target instanceof HTMLButtonElement) fireEvent.click(target);
    else if (target instanceof HTMLInputElement) {
      const submit = target.form?.querySelector<HTMLButtonElement>("button[type=submit]");
      if (submit && !submit.disabled) fireEvent.click(submit);
    }
  });
}

beforeEach(() => { vi.resetAllMocks(); });

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

describe("input", () => {
  it("is ready on opening and looks up a fast scan ending in Enter", async () => {
    show();
    expect(field()).toHaveFocus();
    expect(screen.getByText(/Nothing scanned yet/)).toBeInTheDocument();
    burst();
    expect(await screen.findByText(/Existing product found/)).toBeInTheDocument();
    expect(lookups()).toEqual([["org", "/items/by-barcode", { barcode: CODE }]]);
  });

  it("accepts typing and pasting, and trims spaces", async () => {
    show();
    await userEvent.setup({ delay: 70 }).type(field(), "  ABC-1 {Enter}"); // as fast as a person
    await userEvent.click(await button("Cancel"));
    await waitFor(() => expect(field()).toHaveFocus());
    await userEvent.paste(" 555 ");
    await userEvent.click(await button("Search"));
    await screen.findByRole("dialog");
    expect(lookups().map((call) => call[2].barcode)).toEqual(["ABC-1", "555"]);
  });

  it("does not look up an empty barcode, and clears", async () => {
    show();
    await userEvent.type(field(), "  {Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("Scan or type a barcode first");
    await userEvent.click(await button("Clear"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(field()).toHaveValue("");
    expect(field()).toHaveFocus();
    expect(lookups()).toHaveLength(0);
  });

  it("shows loading, then an error that can be retried", async () => {
    let fail: (error: Error) => void = () => undefined;
    let answer: () => unknown = () => new Promise((_resolve, reject) => { fail = reject; });
    show(() => answer());
    burst();
    expect(await screen.findByRole("status")).toHaveTextContent(`Looking up ${CODE}`);
    act(() => fail(new Error("Server is down.")));
    expect(await screen.findByText(/Server is down/)).toBeInTheDocument();
    answer = () => found;
    await userEvent.click(await button("Search"));
    expect(await screen.findByText(/Existing product found/)).toBeInTheDocument();
  });
});

describe("any page", () => {
  const popup = () => screen.findByText(/Existing product found/);

  it("opens the popup with nothing focused", async () => {
    show(found, ADMIN, "/other");
    burst();
    expect(await popup()).toBeInTheDocument();
    expect(lookups()).toEqual([["org", "/items/by-barcode", { barcode: CODE }]]);
  });

  it("leaves the field and the page as they were, and returns there", async () => {
    show(found, ADMIN, "/other");
    await userEvent.type(screen.getByLabelText("Note"), "half written");
    await new Promise((resolve) => setTimeout(resolve, 120));
    burst();
    await popup();
    await userEvent.click(await button("Cancel"));
    await waitFor(() => expect(screen.getByLabelText("Note")).toHaveFocus());
    expect(screen.getByLabelText("Note")).toHaveValue("half written");
    expect(submitted).not.toHaveBeenCalled();
  });

  it("never presses the focused button", async () => {
    show(found, ADMIN, "/other");
    screen.getByRole("button", { name: "Delete" }).focus();
    burst("12 345 678");
    await popup();
    expect(deleted).not.toHaveBeenCalled();
  });

  it("does not mistake typing for a scan", async () => {
    show(found, ADMIN, "/other");
    await userEvent.setup({ delay: 70 }).type(screen.getByLabelText("Note"), "12345{Enter}");
    expect(screen.getByLabelText("Note")).toHaveValue("12345");
    expect(submitted).toHaveBeenCalledTimes(1);
    expect(lookups()).toHaveLength(0);
  });

  it("does not reload the list when scanning in its search box", async () => {
    show(found, ADMIN, "/inventory/items");
    await screen.findByText("Sunmica strip");
    await userEvent.click(screen.getByLabelText("Search items"));
    burst();
    await popup();
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(api.get.mock.calls.filter(([, path, params]) => path === "/items" && params.page_size !== 1)).toHaveLength(1);
  });

  it("shows the next product when another barcode is scanned", async () => {
    show(() => (lookups().length === 1 ? found : { ...found, item: { ...item, id: "i2", name: "Second" } }), ADMIN, "/other");
    burst();
    await popup();
    burst();
    expect(lookups()).toHaveLength(1);
    burst("22222222");
    expect(await screen.findByRole("heading", { name: "Second" })).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("replaces, not extends, the barcode when scanning into the add form", async () => {
    show({ item: null }, ADMIN, "/other");
    burst();
    await userEvent.click(await button("Accept / Add Product"));
    const barcode = await screen.findByLabelText("Barcode");
    barcode.focus();
    burst(); burst("777777");
    expect(barcode).toHaveValue("777777");
    expect(lookups()).toHaveLength(1);
  });

  it("does nothing on the login page", async () => {
    show(found, ADMIN, "/auth");
    screen.getByLabelText("Email").focus();
    burst();
    expect(screen.getByLabelText("Email")).toHaveValue(CODE);
    expect(lookups()).toHaveLength(0);
  });

  it("reports a failed lookup", async () => {
    show(() => { throw new Error("Server is down."); }, ADMIN, "/other");
    burst();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Server is down.")));
  });
});

describe("repeated scans", () => {
  it("looks up once while busy and never presses a popup button", async () => {
    show();
    burst(); burst(); burst();
    const dialog = await screen.findByRole("dialog");
    burst(); burst();
    expect(within(dialog).getByRole("button", { name: "Check In" })).toBeInTheDocument();
    expect(lookups()).toHaveLength(1);
    expect(api.write).not.toHaveBeenCalled();
  });

  it("cannot submit an open form, whichever field has focus", async () => {
    show();
    burst();
    await userEvent.click(await button("Check In"));
    for (const name of [/Quantity/, /Supplier/, /Location/]) {
      await userEvent.click(await screen.findByLabelText(name));
      burst("12345678");
      if (name.source === "Quantity") expect(screen.getByLabelText(name)).toHaveValue("");
    }
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(api.write).not.toHaveBeenCalled();
  });

  it("sends a confirmed action once, however often it is clicked", async () => {
    let finish: (value: unknown) => void = () => undefined;
    api.write.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    show();
    burst();
    await userEvent.click(await button("Check In"));
    await userEvent.type(await screen.findByLabelText(/Quantity/), "5");
    await userEvent.click(await button("Check in"));
    const yes = await button("Yes, check in");
    act(() => { for (let i = 0; i < 5; i++) yes.click(); });
    await waitFor(() => expect(yes).toBeDisabled());
    expect(api.write).toHaveBeenCalledTimes(1);
    expect(api.write).toHaveBeenCalledWith("org", "POST", "/movements", expect.objectContaining({
      item_id: "i1", movement_type: "STOCK_IN", quantity: 5, location: "Rack 1",
      operation_id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
    }));
    act(() => finish({ movement_type: "STOCK_IN", quantity: 5, unit: "metre", balance_after: 15 }));
    expect(await screen.findByText("Checked in 5 metre · 15 metre available")).toBeInTheDocument();
    await waitFor(() => expect(field()).toHaveFocus());
  });
});

describe("existing product", () => {
  it("puts stock out, but not more than is available", async () => {
    api.write.mockResolvedValue({ request: {}, movement: { movement_type: "ISSUE", quantity: 4, unit: "metre", balance_after: 6 } });
    show();
    burst();
    await userEvent.click(await button("Check Out"));
    const amount = await screen.findByLabelText(/Quantity/);
    await userEvent.type(screen.getByLabelText(/Person requesting/), "Asha");
    await userEvent.type(screen.getByLabelText(/Reason/), "Expo");
    await userEvent.type(amount, "11");
    expect(screen.getByRole("alert")).toHaveTextContent("Only 10 metre available");
    expect(await button("Check out")).toBeDisabled();
    await userEvent.clear(amount);
    await userEvent.type(amount, "4");
    await userEvent.click(await button("Check out"));
    expect(api.write).not.toHaveBeenCalled();
    await userEvent.click(await button("Yes, check out"));
    expect(await screen.findByText("Checked out 4 metre · 6 metre available")).toBeInTheDocument();
    expect(api.write).toHaveBeenCalledWith("org", "POST", "/items/i1/issue",
      expect.objectContaining({ quantity: 4, person_requesting: "Asha", reason: "Expo" }));
  });

  const holder = {
    id: "r1", item_id: "i1", item_name: "Sunmica strip", unit: "metre", available_quantity: 7, issue_type: "OFFICE", issued_by_name: "Ravi",
    issued_on: "2026-03-01", person_requesting: "Asha", quantity_to_return: 3, location: "Meeting room", department: null, project: null,
  };
  const lent = { ...found, item: { ...item, available_quantity: 7, office_quantity: 3 }, out_requests: [holder] };

  it("issues for office use with person, place and issuer", async () => {
    api.write.mockResolvedValue({ request: {}, movement: { movement_type: "ISSUE", issue_type: "OFFICE", quantity: 3, unit: "metre", balance_after: 7 } });
    show();
    burst();
    await userEvent.click(await button("Office Use"));
    await userEvent.type(await screen.findByLabelText(/Quantity/), "3");
    await userEvent.type(screen.getByLabelText(/Issued to/), "Asha");
    expect(screen.getByLabelText(/Issued by/)).toHaveValue("Ravi");
    expect(await button("Issue for office use")).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Location in office/), "Meeting room");
    await userEvent.click(await button("Issue for office use"));
    await userEvent.click(await button("Yes, issue for office use"));
    expect(await screen.findByText("Office use 3 metre · 7 metre available")).toBeInTheDocument();
    expect(api.write).toHaveBeenCalledWith("org", "POST", "/items/i1/issue",
      expect.objectContaining({ issue_type: "OFFICE", quantity: 3, person_requesting: "Asha", location: "Meeting room", handled_by: "Ravi" }));
  });

  it("shows who has it, where, and who issued it", async () => {
    show(lent, VIEWER);
    burst();
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("3 in office use")).toBeInTheDocument();
    expect(dialog.getByText(/Asha · 3 metre/)).toBeInTheDocument();
    expect(dialog.getByText("At: Meeting room")).toBeInTheDocument();
    expect(dialog.getByText("Issued by: Ravi · 2026-03-01")).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: "Return" })).not.toBeInTheDocument();
  });

  it("asks on Check In whether it came back or is new stock", async () => {
    api.write.mockResolvedValue({ request: {}, movement: { movement_type: "RETURN", issue_type: "OFFICE", quantity: 3, unit: "metre", balance_after: 10 } });
    show(lent);
    burst();
    await userEvent.click(await button("Check In"));
    expect(await button("New stock")).toBeEnabled();
    await userEvent.click(await button("This came back"));
    expect(await screen.findByLabelText(/Quantity/)).toHaveValue("3");
    await userEvent.click(await button("Return"));
    expect(await screen.findByText("Returned 3 metre · 10 metre available")).toBeInTheDocument();
    expect(api.write).toHaveBeenCalledTimes(1);
    expect(api.write).toHaveBeenCalledWith("org", "POST", "/requests/r1/return", expect.objectContaining({ quantity: 3 }));
  });

  it("changes location with the old and new place shown", async () => {
    api.write.mockResolvedValue({ location_change: { from_location: "Rack 1", to_location: "Hall 3", quantity: 10 } });
    show();
    burst();
    await userEvent.click(await button("Change Location"));
    await userEvent.type(await screen.findByLabelText(/New location/), "Hall 3");
    await userEvent.type(screen.getByLabelText(/Reason/), "Event");
    await userEvent.click(await button("Change location"));
    expect(await screen.findByText(/10 metre from Rack 1 to Hall 3/)).toBeInTheDocument();
    await userEvent.click(await button("Yes, change location"));
    expect(await screen.findByText("Moved 10 metre · Rack 1 → Hall 3")).toBeInTheDocument();
    expect(api.write).toHaveBeenCalledWith("org", "POST", "/items/i1/location",
      expect.objectContaining({ to_location: "Hall 3", person_responsible: "Ravi", reason: "Event" }));
  });

  it.each([
    ["manager", MANAGER, ["Check Out", "Office Use"], ["Check In", "Change Location", "Request Check Out"]],
    ["staff", STAFF, ["Request Check Out", "Request Office Use"], ["Check In", "Check Out", "Office Use", "Change Location"]],
    ["viewer", VIEWER, [], ["Check In", "Check Out", "Change Location", "Request Check Out"]],
  ])("shows a %s only what they may do", async (_role, permissions, yes, no) => {
    show(found, permissions);
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("org", "/me", {}));
    burst();
    await screen.findByText("10 metre");
    for (const name of yes) expect(await button(name)).toBeEnabled();
    for (const name of no) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  });
});

describe("new product", () => {
  it("creates nothing when rejected and is ready for the next scan", async () => {
    show({ item: null });
    burst();
    expect(await screen.findByText("Barcode not found. Do you want to add this product to inventory?")).toBeInTheDocument();
    await userEvent.click(await button("Reject / Cancel"));
    await waitFor(() => expect(field()).toHaveFocus());
    expect(field()).toHaveValue("");
    expect(api.write).not.toHaveBeenCalled();
    expect(screen.getByText("Not added")).toBeInTheDocument();
  });

  it("adds the product with the scanned barcode", async () => {
    api.write.mockResolvedValue({ ...item, name: "New panel", available_quantity: 3, unit: "piece" });
    show({ item: null });
    burst();
    await userEvent.click(await button("Accept / Add Product"));
    expect(await screen.findByLabelText("Barcode")).toHaveValue(CODE);
    await userEvent.type(screen.getByLabelText(/Item name/), "New panel");
    const opening = screen.getByLabelText(/Opening quantity/);
    await userEvent.clear(opening);
    await userEvent.type(opening, "3");
    await userEvent.click(await button("Save"));
    expect(await screen.findByText("Added · 3 piece available")).toBeInTheDocument();
    expect(api.write).toHaveBeenCalledWith("org", "POST", "/items",
      expect.objectContaining({ barcode: CODE, name: "New panel", opening_quantity: 3 }));
  });

  it("adds a product image, and shows an unreadable one as an error", async () => {
    api.write.mockResolvedValue({ ...item, name: "Lamp" });
    show({ item: null });
    burst();
    await userEvent.click(await button("Accept / Add Product"));
    const file = new File(["x"], "lamp.jpg", { type: "image/jpeg" });
    vi.mocked(shrinkImage).mockRejectedValueOnce(new Error("This picture could not be read."));
    await userEvent.upload(await screen.findByLabelText("Product image file"), file);
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be read");

    vi.mocked(shrinkImage).mockResolvedValue("data:image/jpeg;base64,QUJD");
    await userEvent.upload(screen.getByLabelText("Product image file"), file);
    expect(await screen.findByAltText("Selected product image")).toHaveAttribute("src", "data:image/jpeg;base64,QUJD");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Item name/), "Lamp");
    await userEvent.click(await button("Save"));
    await waitFor(() => expect(api.write).toHaveBeenCalledWith("org", "POST", "/items", expect.objectContaining({ name: "Lamp", image: "QUJD" })));
  });

  it("shows the saved image in the popup", async () => {
    api.image.mockResolvedValue("data:image/jpeg;base64,QUJD");
    show({ ...found, item: { ...item, image_id: "p1" } });
    burst();
    expect(await screen.findByAltText("Sunmica strip")).toHaveAttribute("src", "data:image/jpeg;base64,QUJD");
    expect(api.image).toHaveBeenCalledWith("org", "i1");
  });

  it("keeps the form open when the barcode was taken meanwhile", async () => {
    api.write.mockRejectedValue(new Error("Another item in this organisation already uses this barcode"));
    show({ item: null });
    burst();
    await userEvent.click(await button("Accept / Add Product"));
    await userEvent.type(await screen.findByLabelText(/Item name/), "Copy");
    await userEvent.click(await button("Save"));
    await waitFor(() => expect(api.write).toHaveBeenCalledTimes(1));
    expect(await button("Save")).toBeEnabled();
    expect(screen.getByLabelText(/Item name/)).toHaveValue("Copy");
  });

  it("does not offer adding to people who cannot", async () => {
    show({ item: null }, STAFF);
    burst();
    expect(await screen.findByText(/Ask an admin/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add Product/ })).not.toBeInTheDocument();
  });
});
