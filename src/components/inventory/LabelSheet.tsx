import { useMemo } from "react";
import type { InventoryItem } from "@/lib/inventoryApi";
import { A4, barcodePath, barWidth, margins, Sheet } from "@/lib/labels";

export type LabelItem = Pick<InventoryItem, "id" | "name" | "barcode" | "storage_location">;

function ItemLabel({ item, sheet, location }: { item: LabelItem; sheet: Sheet; location: boolean }) {
  const { path, units } = useMemo(() => barcodePath(item.barcode!), [item.barcode]);
  const large = sheet.height >= 30;
  const line = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%", flexShrink: 0 } as const;
  return (
    <div style={{ height: "100%", padding: "1.5mm 1mm", display: "flex", flexDirection: "column", alignItems: "center", lineHeight: 1.4 }}>
      <div style={{ ...line, fontSize: large ? "3.6mm" : "2.6mm", fontWeight: 600 }}>{item.name}</div>
      <svg role="img" aria-label={`Barcode ${item.barcode}`} viewBox={`0 0 ${units} 1`} preserveAspectRatio="none"
        style={{ width: `${units * barWidth(units, sheet.width)}mm`, flex: "1 1 0", minHeight: 0, maxHeight: "20mm", margin: "0.8mm 0" }}>
        <path d={path} fill="#000" />
      </svg>
      <div style={{ ...line, fontSize: large ? "3.2mm" : "2.4mm", fontFamily: "monospace" }}>{item.barcode}</div>
      {location && item.storage_location && <div style={{ ...line, fontSize: large ? "3mm" : "2.2mm" }}>{item.storage_location}</div>}
    </div>
  );
}

/** One A4 page at its real size. Null leaves a sticker empty. */
export function LabelSheet({ labels, sheet, location, outlines }: {
  labels: (LabelItem | null)[]; sheet: Sheet; location: boolean; outlines?: boolean;
}) {
  const { left, top } = margins(sheet);
  return (
    <div className="label-sheet" style={{ position: "relative", overflow: "hidden", width: `${A4.width}mm`, height: `${A4.height}mm`, background: "#fff", color: "#000" }}>
      {labels.map((item, index) => (item || outlines) && (
        <div key={index} style={{
          position: "absolute", overflow: "hidden", width: `${sheet.width}mm`, height: `${sheet.height}mm`,
          left: `${left + (index % sheet.columns) * (sheet.width + sheet.gapX)}mm`,
          top: `${top + Math.floor(index / sheet.columns) * (sheet.height + sheet.gapY)}mm`,
          outline: outlines ? "1px dashed #bbb" : undefined, outlineOffset: -1,
        }}>
          {item && <ItemLabel item={item} sheet={sheet} location={location} />}
        </div>
      ))}
    </div>
  );
}
