import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useInventoryAccess, useInventoryItem } from "@/hooks/useInventory";
import type { InventoryItem, InventoryRequest } from "@/lib/inventoryApi";
import { GivePermanentlyDialog } from "./GivePermanentlyDialog";
import { ItemPicker } from "./ItemPicker";
import { LocationDialog } from "./LocationDialog";
import { MovementDialog } from "./MovementDialog";
import { OutList } from "./OutList";
import { NewRequestDialog } from "./RequestDialogs";
import { DataState } from "./shared";

export type ActionKind = "checkin" | "checkout" | "return" | "move" | "give" | "request";
/** Without an item, the person is asked to choose one first. */
export interface ItemAction { kind: ActionKind; item?: InventoryItem }

const CARDS: { kind: ActionKind; title: string; sign: string; help: string; colour: string }[] = [
  { kind: "checkin", title: "Check in", sign: "+", help: "New stock arrived", colour: "in" },
  { kind: "checkout", title: "Check out", sign: "−", help: "Someone needs it", colour: "out" },
  { kind: "return", title: "Return", sign: "↩", help: "Someone brought it back", colour: "back" },
  { kind: "move", title: "Move", sign: "⇄", help: "Change storage place", colour: "move" },
  { kind: "give", title: "Give permanently", sign: "★", help: "Not coming back", colour: "move" },
  { kind: "request", title: "Request", sign: "✋", help: "Ask for an item", colour: "info" },
];

/** What this person may do. Issuing without a request also needs the right to approve one. */
export function useAllowedActions() {
  const { can } = useInventoryAccess();
  const issue = can("stock.issue") && can("requests.approve");
  const allowed: Record<ActionKind, boolean> = {
    checkin: can("stock.receive"), checkout: issue, return: can("stock.return"), move: can("stock.move"),
    give: issue, request: can("requests.create"),
  };
  return allowed;
}

/** The large buttons, for one item or for any. */
export function ActionCards({ item, nothingOut }: { item?: InventoryItem; nothingOut?: boolean }) {
  const allowed = useAllowedActions();
  const [action, setAction] = useState<ItemAction | null>(null);
  const cards = CARDS.filter((card) => allowed[card.kind]);
  if (!cards.length) return null;
  const off = (kind: ActionKind) => (!!item && (kind === "checkout" || kind === "give") && item.available_quantity <= 0)
    || (kind === "return" && !!nothingOut);

  return (
    <>
      <div className="sgrid">
        {cards.map(({ kind, title, sign, help, colour }) => (
          <button key={kind} type="button" aria-label={title} disabled={off(kind)} onClick={() => setAction({ kind, item })} className={`act ${colour}`}>
            <b>{sign} {title}</b>
            <span>{help}</span>
          </button>
        ))}
      </div>
      <ActionDialogs action={action} onClose={() => setAction(null)} />
    </>
  );
}

/** The form behind each action. */
export function ActionDialogs({ action, onClose }: { action: ItemAction | null; onClose: () => void }) {
  if (!action) return null;
  // A new action starts again, without the item chosen for the one before.
  return <Open key={`${action.kind}:${action.item?.id}`} action={action} onClose={onClose} />;
}

function Open({ action, onClose }: { action: ItemAction; onClose: () => void }) {
  const [item, setItem] = useState(action.item ?? null);
  if (action.kind === "request") return <NewRequestDialog item={action.item} onClose={onClose} />;
  if (!item) {
    return (
      <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{CARDS.find((card) => card.kind === action.kind)?.title}</DialogTitle>
            <DialogDescription>Choose the item first.</DialogDescription>
          </DialogHeader>
          <ItemPicker value={null} onChange={setItem} />
        </DialogContent>
      </Dialog>
    );
  }
  if (action.kind === "checkin") return <MovementDialog action={{ type: "STOCK_IN", item }} onClose={onClose} />;
  if (action.kind === "checkout") return <MovementDialog action={{ type: "ISSUE", item, issueType: "OUTSIDE" }} onClose={onClose} />;
  if (action.kind === "move") return <LocationDialog item={item} onClose={onClose} />;
  if (action.kind === "give") return <GivePermanentlyDialog item={item} onClose={onClose} />;
  return <ReturnChooser item={item} onClose={onClose} />;
}

/** Stock only comes back against the loan it went out on, so that is chosen first. */
function ReturnChooser({ item, onClose }: { item: InventoryItem; onClose: () => void }) {
  const query = useInventoryItem(item.id);
  const [loan, setLoan] = useState<InventoryRequest | null>(null);
  if (loan) return <MovementDialog action={{ type: "RETURN", request: loan }} onClose={onClose} />;
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Return {item.name}</DialogTitle>
          <DialogDescription>Who is bringing it back?</DialogDescription>
        </DialogHeader>
        <DataState query={query} empty={!query.data?.out_requests.length} emptyMessage="Nobody has this item right now.">
          <OutList rows={query.data?.out_requests ?? []} action="Return" onReturn={setLoan} />
        </DataState>
      </DialogContent>
    </Dialog>
  );
}
