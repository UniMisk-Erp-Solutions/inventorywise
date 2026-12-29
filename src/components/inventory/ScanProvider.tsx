import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Building2, Loader2, MapPin, PackageCheck, PackageX } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { Scan, ScanContext, useScannerKeys } from "@/hooks/useBarcodeScanner";
import { useBarcodeLookup, useInventoryAccess } from "@/hooks/useInventory";
import type { BarcodeResult, InventoryItem, InventoryMovement, IssueType } from "@/lib/inventoryApi";
import { ItemFormDialog } from "./ItemFormDialog";
import { ItemImage } from "./ItemImage";
import { LocationDialog } from "./LocationDialog";
import { MovementDialog, StockAction } from "./MovementDialog";
import { OutList } from "./OutList";
import { NewRequestDialog } from "./RequestDialogs";
import { issueLabel, joined, movementLabel, outSummary, quantity, StockBadge } from "./shared";

type Step = "result" | "add" | "move" | "check-in" | { request: IssueType } | { action: StockAction };

const doneLabel = (m: InventoryMovement) => (m.movement_type === "STOCK_IN" ? "Checked in" : m.movement_type === "RETURN" ? "Returned"
  : m.issue_type === "OFFICE" ? "Office use" : m.issue_type === "PERMANENT" ? "Given permanently" : "Checked out");

/** Popup for a scan result. Nothing is focused, so another scan cannot press a button. */
function ScanPopup({ icon, title, description, onClose, children }: {
  icon: ReactNode; title: string; description: ReactNode; onClose: () => void; children: ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent ref={content} tabIndex={-1} className="max-h-[90vh] overflow-y-auto focus:outline-none"
        onOpenAutoFocus={(e) => { e.preventDefault(); content.current?.focus(); }}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">{icon}{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Opens the scan popup on every signed-in page. It lives above the pages, so changing page
 * or reloading data never closes or resets it, and the page underneath keeps its state.
 */
export function ScanProvider({ children }: { children: ReactNode }) {
  const { currentOrg } = useAuth();
  const { pathname } = useLocation();
  const { can } = useInventoryAccess();
  const { mutate, reset, isPending, error } = useBarcodeLookup();
  const busy = useRef(false);
  const returnTo = useRef<HTMLElement | null>(null);
  const [barcode, setBarcode] = useState("");
  const [result, setResult] = useState<BarcodeResult>({ item: null });
  const [step, setStep] = useState<Step | null>(null);
  const [recent, setRecent] = useState<Scan[]>([]);
  const item = result.item;

  const orgId = currentOrg?.id;
  const latestOrg = useRef(orgId);
  latestOrg.current = orgId;
  const enabled = !!orgId && pathname !== "/" && pathname !== "/auth";

  // Another page closes the popup; another organisation also starts with an empty scanner.
  useEffect(() => setStep(null), [pathname, orgId]);
  useEffect(() => { setRecent([]); reset(); }, [orgId, reset]);

  const lookUp = useCallback((value: string) => {
    if (busy.current) return;
    if (!/^[ -~]{1,100}$/.test(value)) {
      toast.error("This barcode contains characters that are not allowed, or is too long.");
      return;
    }
    busy.current = true;
    setBarcode(value);
    mutate(value, {
      onSuccess: (found) => {
        if (latestOrg.current !== orgId) return;
        setResult(found);
        setRecent((r) => [{ id: Date.now(), barcode: value, item: found.item ?? undefined, outcome: found.item ? "Viewed" : "Not found" }, ...r].slice(0, 10));
        setStep("result");
      },
      onError: (e) => { toast.error(`Could not look up ${value}. ${e.message}`); },
      onSettled: () => { busy.current = false; },
    });
  }, [mutate, orgId]);

  useScannerKeys(enabled,
    // The result popup may be replaced by the next product; any other open dialog keeps the scan.
    () => step === "result" || !document.querySelector("[role=dialog][data-state=open], [role=alertdialog][data-state=open]"),
    (value) => {
      if (step === "result" && value === barcode) return;
      if (!step) returnTo.current = document.activeElement as HTMLElement | null;
      lookUp(value);
    });

  // Back to where the person was, once the dialog has finished moving focus itself.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (step) { wasOpen.current = true; return; }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    const timer = setTimeout(() => {
      const target = document.querySelector<HTMLElement>("[data-scan-input]") ?? returnTo.current;
      returnTo.current = null;
      if (target?.isConnected) target.focus({ preventScroll: true });
    }, 50);
    return () => clearTimeout(timer);
  }, [step]);

  /** Updates the newest entry with what happened to it. */
  const note = (outcome: string, saved?: InventoryItem) =>
    setRecent(([latest, ...older]) => [{ ...latest, outcome, item: saved ?? latest.item }, ...older]);
  const close = () => setStep(null);
  const returnable = can("stock.return");
  const active = item?.status === "ACTIVE";
  const approved = result.approved_requests ?? [];
  const out = result.out_requests ?? [];
  const act = (action: StockAction) => setStep({ action });
  const context = useMemo(() => ({ lookUp, barcode, isPending, error, reset, recent }),
    [lookUp, barcode, isPending, error, reset, recent]);

  return (
    <ScanContext.Provider value={context}>
      {children}

      {enabled && isPending && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full border border-border bg-card px-5 py-3 text-sm shadow-lg">
          <Loader2 className="h-4 w-4 animate-spin" />Looking up {barcode}...
        </div>
      )}

      {step === "result" && item && (
        <ScanPopup icon={<PackageCheck className="h-5 w-5 text-success" />} title={item.name} onClose={close}
          description={<>Existing product found · <span className="font-mono">{item.barcode}</span></>}>
          <div className="flex items-center gap-4 rounded-lg bg-muted/50 p-4">
            {item.image_id && <ItemImage item={item} className="h-20 w-20" />}
            <div className="flex-1">
              <p className="text-sm text-muted-foreground">Available now</p>
              <p className="text-2xl font-bold">{quantity(item.available_quantity, item.unit)}</p>
              {outSummary(item) && <p className="text-sm text-muted-foreground">{outSummary(item)}</p>}
            </div>
            {active ? <StockBadge status={item.stock_status} /> : <Badge variant="outline">Archived</Badge>}
          </div>
          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div><dt className="text-muted-foreground">Location</dt><dd className="font-medium">{item.storage_location ?? "—"}</dd></div>
            <div><dt className="text-muted-foreground">Category</dt><dd className="font-medium">{item.category ?? "—"}</dd></div>
            {can("movements.view") && (
              <>
                <div>
                  <dt className="text-muted-foreground">Last movement</dt>
                  <dd className="font-medium">{result.last_movement
                    ? joined(movementLabel(result.last_movement), quantity(result.last_movement.quantity, item.unit), result.last_movement.movement_date)
                    : "None yet"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Last location change</dt>
                  <dd className="font-medium">{result.last_location_change
                    ? `${result.last_location_change.from_location ?? "—"} → ${result.last_location_change.to_location} · ${result.last_location_change.change_date}`
                    : "None yet"}</dd>
                </div>
              </>
            )}
          </dl>
          {out.length > 0 && (
            <div className="rounded-lg border border-border px-4 pt-3">
              <p className="text-sm font-medium">Who has it now</p>
              <OutList rows={out} action="Return" onReturn={can("stock.return") ? (request) => act({ type: "RETURN", request }) : undefined} />
            </div>
          )}
          {active && approved.length > 0 && (
            <div className="space-y-2 rounded-lg border border-border p-4 text-sm">
              <p className="font-medium">Already approved, waiting to be issued</p>
              {approved.map((request) => (
                <div key={request.id} className="flex items-center justify-between gap-3">
                  <span>{joined(request.person_requesting, issueLabel(request.issue_type), request.location, request.project, quantity(request.quantity_to_issue, request.unit))}</span>
                  <Button size="sm" variant="outline" onClick={() => act({ type: "ISSUE", request })}>Issue this request</Button>
                </div>
              ))}
            </div>
          )}
          {active && (
            <div className="grid gap-2 sm:grid-cols-2">
              {(can("stock.receive") || (returnable && out.length > 0)) && <Button variant="softSuccess" className="gap-2" onClick={() => (returnable && out.length ? setStep("check-in") : act({ type: "STOCK_IN", item }))}><ArrowDownToLine className="h-4 w-4" />Check In</Button>}
              {can("stock.issue") && can("requests.approve")
                ? (
                  <>
                    <Button variant="softWarning" className="gap-2" disabled={item.available_quantity === 0} onClick={() => act({ type: "ISSUE", item, issueType: "OUTSIDE" })}><ArrowUpFromLine className="h-4 w-4" />Check Out</Button>
                    <Button variant="outline" className="gap-2" disabled={item.available_quantity === 0} onClick={() => act({ type: "ISSUE", item, issueType: "OFFICE" })}><Building2 className="h-4 w-4" />Office Use</Button>
                  </>
                )
                : can("requests.create") && (
                  <>
                    <Button variant="softWarning" className="gap-2" onClick={() => setStep({ request: "OUTSIDE" })}><ArrowUpFromLine className="h-4 w-4" />Request Check Out</Button>
                    <Button variant="outline" className="gap-2" onClick={() => setStep({ request: "OFFICE" })}><Building2 className="h-4 w-4" />Request Office Use</Button>
                  </>
                )}
              {can("stock.move") && <Button variant="soft" className="gap-2" onClick={() => setStep("move")}><MapPin className="h-4 w-4" />Change Location</Button>}
            </div>
          )}
          {active && can("requests.create") && <p className="text-xs text-muted-foreground">Check Out: it leaves the office. Office Use: it stays in the office with a person.</p>}
          <DialogFooter>
            <Button asChild variant="ghost"><Link to={`/inventory/items/${item.id}`} onClick={close}>View details</Link></Button>
            <Button variant="outline" onClick={close}>Cancel</Button>
          </DialogFooter>
        </ScanPopup>
      )}

      {step === "result" && !item && (
        <ScanPopup icon={<PackageX className="h-5 w-5 text-warning" />} title="Barcode not found" onClose={() => { note("Not added"); close(); }}
          description={can("items.manage") ? "Barcode not found. Do you want to add this product to inventory?" : "Barcode not found. Ask an admin to add this product."}>
          <p className="break-all rounded-lg bg-muted/50 p-4 text-center font-mono text-lg">{barcode}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => { note("Not added"); close(); }}>{can("items.manage") ? "Reject / Cancel" : "Close"}</Button>
            {can("items.manage") && <Button onClick={() => setStep("add")}>Accept / Add Product</Button>}
          </DialogFooter>
        </ScanPopup>
      )}

      {step === "check-in" && item && (
        <ScanPopup icon={<ArrowDownToLine className="h-5 w-5 text-success" />} title="What is coming in?" description={item.name} onClose={close}>
          <OutList rows={out} action="This came back" onReturn={(request) => act({ type: "RETURN", request })} />
          <DialogFooter>
            <Button variant="outline" onClick={close}>Cancel</Button>
            {active && can("stock.receive") && <Button onClick={() => act({ type: "STOCK_IN", item })}>New stock</Button>}
          </DialogFooter>
        </ScanPopup>
      )}
      {step === "add" && (
        <ItemFormDialog barcode={barcode} onClose={close}
          onSaved={(saved) => note(`Added · ${quantity(saved.available_quantity, saved.unit)} available`, saved)} />
      )}
      {step === "move" && item && (
        <LocationDialog item={item} onClose={close}
          onSaved={(c) => note(`Moved ${quantity(c.quantity, item.unit)} · ${c.from_location ?? "No location"} → ${c.to_location}`)} />
      )}
      {step && typeof step === "object" && "request" in step && item && <NewRequestDialog item={item} issueType={step.request} onClose={close} onSaved={() => note("Request sent for approval")} />}
      {step && typeof step === "object" && "action" in step && (
        <MovementDialog action={step.action} onClose={close}
          onSaved={(m) => note(`${doneLabel(m)} ${quantity(m.quantity, m.unit)} · ${quantity(m.balance_after, m.unit)} available`)} />
      )}
    </ScanContext.Provider>
  );
}
