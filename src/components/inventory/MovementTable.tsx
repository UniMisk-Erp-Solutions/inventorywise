import { Link } from "react-router-dom";
import type { InventoryMovement } from "@/lib/inventoryApi";
import { joined, MovementBadge, quantity } from "./shared";

export function MovementTable({ rows, showItem = true }: { rows: InventoryMovement[]; showItem?: boolean }) {
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>{["Date", "What", "Change", "Left", "Person / project", "Place", "Done by", "Details"].map((h) => <th key={h}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.id}>
              <td className="whitespace-nowrap">{m.movement_date}</td>
              <td>
                <MovementBadge movement={m} />
                {showItem && <div className="muted"><Link to={`/inventory/items/${m.item_id}`}>{m.item_name}</Link></div>}
              </td>
              <td>
                <span className={`chip ${m.quantity_change > 0 ? "ok" : "low"}`}>
                  {m.quantity_change > 0 ? "+" : "−"}{quantity(Math.abs(m.quantity_change), m.unit)}
                </span>
              </td>
              <td className="whitespace-nowrap">{quantity(m.balance_after)}</td>
              <td>{joined(m.person_requesting, m.project, m.department)}</td>
              <td>{m.location ?? "—"}</td>
              <td>{m.handled_by ?? m.created_by_name ?? "—"}</td>
              <td className="muted">{joined(m.reference, m.reason, m.notes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
