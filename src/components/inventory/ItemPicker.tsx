import { useEffect, useState } from "react";
import { ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useInventoryItems } from "@/hooks/useInventory";
import type { InventoryItem } from "@/lib/inventoryApi";
import { quantity } from "./shared";

/** Searches items on the server, so it works with any number of items. */
export function ItemPicker({ value, onChange }: { value: InventoryItem | null; onChange: (item: InventoryItem) => void }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const { data, isPending, isPlaceholderData, error } = useInventoryItems({ search, page_size: 20 }, open);

  // Results arrive after typing, so highlight the first one for Enter to choose.
  // Rows of the previous search are never highlighted: a scan's Enter would choose the wrong item.
  const first = isPlaceholderData ? "" : data?.rows[0]?.id ?? "";
  const [highlighted, setHighlighted] = useState("");
  useEffect(() => setHighlighted(first), [first, search]);

  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium">Item *</span>
      <Popover open={open} onOpenChange={setOpen} modal>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" role="combobox" aria-label="Item" aria-expanded={open}
            className="w-full justify-between font-normal">
            <span className="truncate">{value ? value.name : "Choose an item"}</span>
            <ChevronsUpDown className="h-4 w-4 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
          <Command shouldFilter={false} value={highlighted} onValueChange={setHighlighted}>
            <CommandInput placeholder="Search items..." value={search} onValueChange={setSearch} />
            <CommandList>
              <CommandEmpty>{error ? error.message : isPending ? "Loading..." : "No items found"}</CommandEmpty>
              {data?.rows.map((item) => (
                <CommandItem key={item.id} value={item.id} onSelect={() => { onChange(item); setOpen(false); }}>
                  <span className="flex-1 truncate">{item.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {[item.storage_location, quantity(item.available_quantity, item.unit)].filter(Boolean).join(" · ")}
                  </span>
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
