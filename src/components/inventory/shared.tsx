import { KeyboardEvent, ReactNode, useId } from "react";
import { AlertCircle, Loader2, LucideIcon, PackageOpen } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge, BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { InventoryItem, InventoryMovement, IssueType, MovementType, RequestStatus, StockStatus } from "@/lib/inventoryApi";

type Variant = BadgeProps["variant"];

const STOCK: Record<StockStatus, [string, Variant]> = {
  IN_STOCK: ["In stock", "stockHigh"],
  LOW_STOCK: ["Low stock", "stockMedium"],
  OUT_OF_STOCK: ["Out of stock", "stockLow"],
};
const REQUEST: Record<RequestStatus, [string, Variant]> = {
  PENDING: ["Pending", "softWarning"],
  APPROVED: ["Approved", "softInfo"],
  REJECTED: ["Rejected", "softDestructive"],
  PARTIALLY_ISSUED: ["Partially issued", "softInfo"],
  ISSUED: ["Issued", "softSuccess"],
  CLOSED: ["Returned / Closed", "secondary"],
  CANCELLED: ["Cancelled", "outline"],
};
const MOVEMENT: Record<MovementType, [string, Variant]> = {
  STOCK_IN: ["Check in", "softSuccess"],
  ISSUE: ["Check out", "softWarning"],
  RETURN: ["Return", "soft"],
  DAMAGED: ["Damaged", "softDestructive"],
  LOST: ["Lost", "softDestructive"],
  ADJUSTMENT: ["Adjustment", "softWarning"],
};

const options = <T extends string>(map: Record<T, [string, Variant]>) =>
  (Object.keys(map) as T[]).map((value) => ({ value, label: map[value][0] }));
export const stockStatusOptions = options(STOCK);
export const requestStatusOptions = options(REQUEST);
const OFFICE_USE: [string, Variant] = ["Office use", "softInfo"];
const PERMANENT: [string, Variant] = ["Given permanently", "secondary"];
/** Office use is an ISSUE with its own name; the value carries both parts. */
export const movementTypeOptions = options(MOVEMENT).flatMap((option) => (option.value === "ISSUE"
  ? [{ value: "ISSUE:OUTSIDE", label: option.label }, { value: "ISSUE:OFFICE", label: OFFICE_USE[0] },
      { value: "ISSUE:PERMANENT", label: PERMANENT[0] }] : [option]));
type MovementKind = Pick<InventoryMovement, "movement_type" | "issue_type">;
const movementEntry = (m: MovementKind) =>
  (m.movement_type !== "ISSUE" ? MOVEMENT[m.movement_type]
    : m.issue_type === "OFFICE" ? OFFICE_USE : m.issue_type === "PERMANENT" ? PERMANENT : MOVEMENT.ISSUE);
export const movementLabel = (m: MovementKind) => movementEntry(m)[0];
export const issueLabel = (type: IssueType) =>
  ({ OFFICE: "Office use", OUTSIDE: "Outside office", PERMANENT: PERMANENT[0] })[type];
/** Where the rest of the stock is, or nothing when all of it is on the shelf. */
export const outSummary = (item: Pick<InventoryItem, "office_quantity" | "outside_quantity">) => [
  item.office_quantity > 0 && `${quantity(item.office_quantity)} in office use`,
  item.outside_quantity > 0 && `${quantity(item.outside_quantity)} outside office`,
].filter(Boolean).join(" · ");

const StatusBadge = ({ entry: [label, variant] }: { entry: [string, Variant] }) =>
  <Badge variant={variant} className="whitespace-nowrap">{label}</Badge>;
export const StockBadge = ({ status }: { status: StockStatus }) => <StatusBadge entry={STOCK[status]} />;
export const RequestBadge = ({ status }: { status: RequestStatus }) => <StatusBadge entry={REQUEST[status]} />;
export const MovementBadge = ({ movement }: { movement: MovementKind }) => <StatusBadge entry={movementEntry(movement)} />;

export const quantity = (value: number, unit?: string) =>
  `${value.toLocaleString(undefined, { maximumFractionDigits: 3 })}${unit ? ` ${unit}` : ""}`;
export const joined = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ") || "—";
export const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};
export const isQuantity = (value: string) => /^\d*\.?\d{1,3}$/.test(value.trim()) && Number(value) > 0;

/** Identifies one confirmed form. crypto.randomUUID is missing on plain http:// pages. */
export const newOperationId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
};

/** Put on a form so that a scanner's closing Enter cannot submit it; the button must be used. */
export const ignoreEnter = (e: KeyboardEvent<HTMLFormElement>) => {
  if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
};

export function PageHeader({ icon: Icon, title, description, children }: {
  icon: LucideIcon; title: string; description: string; children?: ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          <p className="text-muted-foreground">{description}</p>
        </div>
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-card">
      <h2 className="border-b border-border px-6 py-4 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** Shows loading, error or empty state, or the content once there is data. */
export function DataState({ query, empty, emptyMessage, children }: {
  query: { isPending: boolean; error: Error | null; refetch: () => unknown };
  empty?: boolean;
  emptyMessage?: ReactNode;
  children: ReactNode;
}) {
  if (query.error) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>Could not load inventory</AlertTitle>
        <AlertDescription className="space-y-3">
          <p>{query.error.message}</p>
          <Button variant="outline" size="sm" onClick={() => query.refetch()}>Try again</Button>
        </AlertDescription>
      </Alert>
    );
  }
  if (query.isPending) {
    return (
      <div role="status" aria-label="Loading" className="flex h-40 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (empty) {
    return (
      <div className="flex flex-col items-center gap-3 px-6 py-12 text-center text-muted-foreground">
        <PackageOpen className="h-10 w-10" />
        <div>{emptyMessage}</div>
      </div>
    );
  }
  return <>{children}</>;
}

export function Pager({ page, pageSize, total, onPage }: {
  page: number; pageSize: number; total: number; onPage: (page: number) => void;
}) {
  if (total <= pageSize) return null;
  const pages = Math.ceil(total / pageSize);
  return (
    <div className="flex items-center justify-between border-t border-border px-6 py-3 text-sm text-muted-foreground">
      <span>Page {page} of {pages} ({total} in total)</span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
        <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </div>
  );
}

export function FilterSelect({ label, value, onChange, options: choices }: {
  label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[];
}) {
  return (
    <Select value={value || "all"} onValueChange={(next) => onChange(next === "all" ? "" : next)}>
      <SelectTrigger className="w-full sm:w-44" aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{label}: all</SelectItem>
        {choices.map((choice) => <SelectItem key={choice.value} value={choice.value}>{choice.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

export function Field({ label, value, onChange, required, multiline, hint, ...input }: {
  label: string; value: string; onChange: (value: string) => void; required?: boolean; multiline?: boolean;
  hint?: string; type?: string; inputMode?: "decimal"; disabled?: boolean; list?: string; max?: string;
  /** A scan replaces the value of this field. */
  "data-scan"?: "barcode";
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}{required && " *"}</Label>
      {multiline
        ? <Textarea id={id} value={value} rows={2} required={required} maxLength={2000} onChange={(e) => onChange(e.target.value)} />
        : <Input id={id} value={value} required={required} maxLength={200} onChange={(e) => onChange(e.target.value)} {...input} />}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Current stock, and what it will be after the change. */
export function StockSummary({ available, unit, change }: { available: number; unit: string; change?: number }) {
  const after = change === undefined ? undefined : Math.round((available + change) * 1000) / 1000;
  return (
    <dl className="grid grid-cols-2 gap-4 rounded-lg bg-muted/50 p-4 text-sm">
      <div>
        <dt className="text-muted-foreground">Available now</dt>
        <dd className="text-lg font-semibold">{quantity(available, unit)}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">After this change</dt>
        <dd className={`text-lg font-semibold ${after !== undefined && after < 0 ? "text-destructive" : ""}`}>
          {after === undefined ? "—" : after < 0 ? "Not enough stock" : quantity(after, unit)}
        </dd>
      </div>
    </dl>
  );
}

export function ConfirmDialog({ open, title, description, action, pending, onConfirm, onCancel }: {
  open: boolean; title: string; description: string; action: string; pending?: boolean;
  onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next && !pending) onCancel(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Go back</AlertDialogCancel>
          <AlertDialogAction disabled={pending} onClick={(e) => { e.preventDefault(); onConfirm(); }}>
            {pending ? "Saving..." : action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
