import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as ZXing from "html5-qrcode/third_party/zxing-js.umd";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encode, margins, SHEETS, sheetProblem } from "@/lib/labels";
import InventoryLabels from "./InventoryLabels";

const api = vi.hoisted(() => ({ get: vi.fn(), write: vi.fn(), image: vi.fn() }));
vi.mock("@/lib/inventoryApi", () => ({ inventoryApi: api }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentOrg: { id: "org" } }) }));

/** Reads the bars with a real barcode reader. */
function read(text: string) {
  const bars = `${"0".repeat(10)}${encode(text)}${"0".repeat(10)}`;
  const [scale, height] = [3, 20];
  const row = Array.from(bars, (bar) => Array(scale).fill(bar === "1" ? 0 : 255)).flat();
  const pixels = Uint8ClampedArray.from(Array(height).fill(row).flat());
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const Z = ZXing as any;
  const bitmap = new Z.BinaryBitmap(new Z.GlobalHistogramBinarizer(new Z.RGBLuminanceSource(pixels, row.length, height)));
  return new Z.Code128Reader().decode(bitmap).getText();
}

describe("barcodes", () => {
  const all = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("");
  it.each(["MS-000123", "8908024208018", "0012345678905", "X001X1OZV3", "CABLE-001", "1", `!${all.slice(1, 48)}!`, all.slice(48)])(
    "reads back as %s", (text) => { expect(read(text)).toBe(text); });
});

describe("sheets", () => {
  it("fits every ready-made sheet on A4", () => {
    for (const sheet of SHEETS) expect(sheetProblem(sheet)).toBeNull();
    expect(margins(SHEETS[1]).left).toBeCloseTo(7.25);
    expect(margins(SHEETS[1]).top).toBeCloseTo(15.15);
  });
  it("refuses sizes that cannot be printed", () => {
    const s = SHEETS[0];
    for (const bad of [{ columns: 4 }, { rows: 9 }, { rows: 1.5 }, { width: 10 }, { gapX: -1 }, { height: NaN }, { right: 90 }]) {
      expect(sheetProblem({ ...s, ...bad })).toBeTruthy();
    }
  });
});

describe("page", () => {
  const panel = { id: "i1", name: "Exhibition panel", barcode: "MS-000001", storage_location: "Godown A" };
  const strip = { id: "i2", name: "Sunmica strip", barcode: null, storage_location: "Rack 2" };
  function show(path = "/inventory/labels", permissions = ["items.view", "items.manage"]) {
    api.get.mockImplementation(async (_org: string, url: string) => {
      if (url === "/me") return { user_id: "u", user_name: "Ravi", role: "x", permissions };
      if (url === "/items") return { rows: [panel, strip], total: 2, page: 1, page_size: 25 };
      return url === "/items/i1" ? panel : strip;
    });
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[path]}><InventoryLabels /></MemoryRouter></QueryClientProvider>);
  }
  const button = (name: string | RegExp) => screen.findByRole("button", { name });
  const printed = () => Array.from(document.querySelectorAll(".label-print .label-sheet"));
  const stickers = (sheet: Element) => sheet.querySelectorAll("svg").length;
  const retype = async (label: string, value: string) => {
    await userEvent.clear(screen.getByLabelText(label));
    await userEvent.type(screen.getByLabelText(label), value);
  };

  beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); window.print = vi.fn(); });

  it("opens with the item it was opened for, and prints the copies over pages", async () => {
    show("/inventory/labels?item=i1");
    expect(await button("Print 1 label")).toBeEnabled();
    await retype("Copies of Exhibition panel", "30");
    await userEvent.click(await button("Print 30 labels"));
    expect(window.print).toHaveBeenCalledTimes(1);
    expect(printed().map(stickers)).toEqual([24, 6]);
    expect(within(printed()[0] as HTMLElement).getAllByText("Godown A")).toHaveLength(24);
    expect(api.write).not.toHaveBeenCalled();
  });

  it("starts later on a part-used sheet and can hide the location", async () => {
    show("/inventory/labels?item=i1");
    await button("Print 1 label");
    await retype("Copies of Exhibition panel", "3");
    await retype("Start at sticker number", "23");
    await userEvent.click(screen.getByLabelText("Show the storage location"));
    expect(printed().map(stickers)).toEqual([2, 1]);
    expect(printed()[0]).not.toHaveTextContent("Godown A");
    await retype("Start at sticker number", "25");
    expect(await button("Print labels")).toBeDisabled();
  });

  it("creates missing barcodes, then prints them", async () => {
    api.write.mockResolvedValue({ rows: [{ ...strip, barcode: "MS-000002" }] });
    show();
    await screen.findByText("Sunmica strip");
    await userEvent.click(await button("Add all shown"));
    expect(await button("Print 1 label")).toBeEnabled();
    await userEvent.click(await button("Generate barcode"));
    expect(await button("Print 2 labels")).toBeEnabled();
    expect(api.write).toHaveBeenCalledWith("org", "POST", "/items/barcodes", { item_ids: ["i2"] });
    expect(printed()[0]).toHaveTextContent("MS-000002");
  });

  it("does not offer creating barcodes without the permission", async () => {
    show("/inventory/labels?item=i2", ["items.view"]);
    expect(await screen.findByText(/Ask an admin/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Generate barcode" })).not.toBeInTheDocument();
    expect(await button("Print labels")).toBeDisabled();
  });

  it("remembers the label size, and stops a size that does not fit", async () => {
    show("/inventory/labels?item=i1");
    await button("Print 1 label");
    await retype("Labels across", "2");
    expect(screen.getByLabelText("Sticker sheet")).toHaveTextContent("My own size");
    await waitFor(() => expect(JSON.parse(localStorage.getItem("stock-register-label-sheet")!).columns).toBe("2"));
    await retype("Label width", "150");
    expect(await screen.findByText(/do not fit/)).toBeInTheDocument();
    expect(await button("Print labels")).toBeDisabled();
    expect(printed()).toEqual([]);
  });

  it("warns when a barcode is too long for the label", async () => {
    panel.barcode = "A-VERY-LONG-BARCODE-THAT-DOES-NOT-FIT";
    show("/inventory/labels?item=i1");
    expect(await screen.findByText(/may not scan/)).toBeInTheDocument();
    panel.barcode = "MS-000001";
  });
});
