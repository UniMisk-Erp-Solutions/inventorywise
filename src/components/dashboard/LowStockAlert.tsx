import { AlertTriangle, Package, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useLowStockItems } from "@/hooks/useDashboardStats";

export function LowStockAlert() {
  const { data: lowStockItems = [], isLoading } = useLowStockItems(4);

  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-6 py-4">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-warning" />
          <h3 className="font-semibold">Low Stock Alerts</h3>
          {lowStockItems.length > 0 && (
            <Badge variant="softWarning" className="ml-2">{lowStockItems.length}</Badge>
          )}
        </div>
      </div>
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : lowStockItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <Package className="h-8 w-8 mb-2 opacity-50" />
          <p className="text-sm">All stock levels are healthy</p>
        </div>
      ) : (
        <div className="divide-y divide-border">
          {lowStockItems.map((item) => (
            <div key={item.id} className="flex items-center gap-4 px-6 py-4 hover:bg-muted/30 transition-colors">
              <div className="h-10 w-10 shrink-0 rounded-lg bg-muted flex items-center justify-center">
                <span className="text-xs font-medium text-muted-foreground">
                  {item.name.slice(0, 2).toUpperCase()}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground truncate">{item.name}</p>
                <p className="text-xs text-muted-foreground">{item.sku || "No SKU"} • {item.locationName}</p>
              </div>
              <div className="text-right">
                <p className="text-sm font-semibold text-destructive">{item.currentQty} left</p>
                <p className="text-xs text-muted-foreground">Min: {item.reorderLevel}</p>
              </div>
              <Button variant="soft" size="sm">Reorder</Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
