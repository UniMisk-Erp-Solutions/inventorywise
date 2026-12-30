import { useState } from "react";
import { Card, Empty } from "@/components/inventory/design";
import { LoanRows } from "@/components/inventory/LoanRows";
import { useOutNow } from "@/hooks/useInventory";

export default function Holding() {
  const [find, setFind] = useState("");
  const rows = useOutNow().filter((r) => `${r.person_requesting} ${r.item_name}`.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <div>
      <h1>Who has what</h1>
      <p className="sub">Everything that has not come back yet.</p>
      <div className="filters"><input type="search" aria-label="Search by person or item" placeholder="Search by person or item" value={find} onChange={(e) => setFind(e.target.value)} /></div>
      <Card title="Out now">{rows.length ? <LoanRows rows={rows} /> : <Empty>Nothing is out.</Empty>}</Card>
    </div>
  );
}
