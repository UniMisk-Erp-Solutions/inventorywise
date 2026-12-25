import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { InventoryRequest } from "@/lib/inventoryApi";
import { issueLabel, joined, quantity } from "./shared";

/** Who has the item now, where, and who issued it. */
export function OutList({ rows, action, onReturn }: {
  rows: InventoryRequest[]; action: string; onReturn?: (request: InventoryRequest) => void;
}) {
  return (
    <ul className="divide-y divide-border text-sm">
      {rows.map((r) => (
        <li key={r.id} className="flex items-center justify-between gap-3 py-3">
          <div className="min-w-0 space-y-1">
            <p className="flex flex-wrap items-center gap-2 font-medium">
              {r.person_requesting} · {quantity(r.quantity_to_return, r.unit)}
              <Badge variant={r.issue_type === "OFFICE" ? "softInfo" : "softWarning"}>{issueLabel(r.issue_type)}</Badge>
            </p>
            <p className="text-muted-foreground">{r.issue_type === "OFFICE" ? "At" : "Gone to"}: {joined(r.location, r.department, r.project)}</p>
            <p className="text-muted-foreground">Issued by: {joined(r.issued_by_name, r.issued_on)}</p>
          </div>
          {onReturn && <Button size="sm" variant="outline" onClick={() => onReturn(r)}>{action}</Button>}
        </li>
      ))}
    </ul>
  );
}
