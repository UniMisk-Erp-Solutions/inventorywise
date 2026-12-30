import { ReactNode } from "react";
import { useItemImage } from "@/hooks/useInventory";
import type { InventoryItem } from "@/lib/inventoryApi";

/* The building blocks of the agreed design, styled by styles/register.css. */

export function Thumb({ item }: { item: Pick<InventoryItem, "id" | "name" | "image_id"> }) {
  const { data } = useItemImage(item);
  return item.image_id && data
    ? <img className="thumb" src={data} alt="" />
    : <span className="thumb" aria-hidden="true">{item.name[0] ?? "?"}</span>;
}

const STOCK = { IN_STOCK: ["ok", "In stock"], LOW_STOCK: ["low", "Low stock"], OUT_OF_STOCK: ["bad", "Out of stock"] } as const;

export function Chip({ item }: { item: InventoryItem }) {
  const [colour, label] = STOCK[item.stock_status];
  return (
    <>
      <span className={`chip ${colour}`}>{label}</span>
      {item.status === "ARCHIVED" && <span className="chip grey">Archived</span>}
    </>
  );
}

export function Card({ title, extra, children }: { title: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="card">
      <div className="head"><h2>{title}</h2>{extra}</div>
      {children}
    </section>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <div className="pad muted">{children}</div>;
