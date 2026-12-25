import { ChangeEvent, useRef, useState } from "react";
import { ImagePlus, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useItemImage } from "@/hooks/useInventory";
import type { InventoryItem } from "@/lib/inventoryApi";
import { shrinkImage } from "@/lib/image";
import { cn } from "@/lib/utils";

function Frame({ src, alt, className }: { src?: string | null; alt: string; className?: string }) {
  return (
    <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted", className)}>
      {src ? <img src={src} alt={alt} className="h-full w-full object-contain" /> : <Package className="h-1/3 w-1/3 min-w-4 text-muted-foreground" />}
    </div>
  );
}

/** The item's photo, or a placeholder of the same size, so nothing moves when it loads. */
export function ItemImage({ item, className }: { item: Pick<InventoryItem, "id" | "name" | "image_id">; className?: string }) {
  const { data } = useItemImage(item);
  return <Frame src={item.image_id ? data : null} alt={item.name} className={className} />;
}

/** `value`: undefined keeps the saved photo, null removes it, a data URL replaces it. */
export function ImageField({ item, value, onChange, onBusy }: {
  item?: InventoryItem; value: string | null | undefined; onChange: (value: string | null | undefined) => void;
  onBusy: (busy: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const has = value === undefined ? !!item?.image_id : !!value;

  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // So that the same file can be chosen again.
    if (!file) return;
    setError("");
    onBusy(true);
    try {
      onChange(await shrinkImage(file));
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      onBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-4">
      {value === undefined && item
        ? <ItemImage item={item} className="h-24 w-24" />
        : <Frame src={value} alt="Selected product image" className="h-24 w-24" />}
      <div className="space-y-2">
        <p className="text-sm font-medium">Product image</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" className="gap-2" onClick={() => input.current?.click()}>
            <ImagePlus className="h-4 w-4" />{has ? "Change image" : "Add image"}
          </Button>
          {has && <Button type="button" size="sm" variant="ghost" onClick={() => onChange(item?.image_id ? null : undefined)}>Remove image</Button>}
        </div>
        <input ref={input} type="file" accept="image/*" aria-label="Product image file" className="hidden" onChange={choose} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    </div>
  );
}
