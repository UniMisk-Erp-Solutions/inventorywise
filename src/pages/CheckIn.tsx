import { useState } from "react";
import {
  ArrowDownToLine,
  ScanBarcode,
  Plus,
  Minus,
  MapPin,
  Package,
  Camera,
  X,
  Check,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useProducts, Product } from "@/hooks/useProducts";
import { useFlatLocations } from "@/hooks/useLocations";
import { useCreateStockTransaction } from "@/hooks/useStockLedger";
import { useSuppliers } from "@/hooks/useSuppliers";
import { toast } from "sonner";

interface CheckInItem {
  id: string;
  product: Product;
  quantity: number;
  locationId: string;
  locationName: string;
}

export default function CheckIn() {
  const [items, setItems] = useState<CheckInItem[]>([]);
  const [scanInput, setScanInput] = useState("");
  const [selectedLocation, setSelectedLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [selectedSupplier, setSelectedSupplier] = useState("");
  const [isScanMode, setIsScanMode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { data: products = [], isLoading: productsLoading } = useProducts();
  const { data: locations = [], isLoading: locationsLoading } = useFlatLocations();
  const { data: suppliers = [] } = useSuppliers();
  const createTransaction = useCreateStockTransaction();

  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanInput.trim()) return;

    const product = products.find(
      (p) => p.barcode_value === scanInput || p.sku?.toLowerCase() === scanInput.toLowerCase() || p.name.toLowerCase().includes(scanInput.toLowerCase())
    );

    if (product) {
      addItem(product);
      setScanInput("");
    } else {
      toast.error("Product not found");
    }
  };

  const addItem = (product: Product) => {
    const existingItem = items.find((i) => i.product.id === product.id);
    
    if (existingItem) {
      setItems(
        items.map((i) =>
          i.product.id === product.id
            ? { ...i, quantity: i.quantity + 1 }
            : i
        )
      );
    } else {
      const location = locations.find((l) => l.id === selectedLocation) || locations[0];
      if (!location) {
        toast.error("Please select a location first");
        return;
      }
      setItems([
        ...items,
        {
          id: `item-${Date.now()}`,
          product,
          quantity: 1,
          locationId: location.id,
          locationName: location.name,
        },
      ]);
    }
  };

  const updateQuantity = (itemId: string, delta: number) => {
    setItems(
      items.map((i) =>
        i.id === itemId
          ? { ...i, quantity: Math.max(1, i.quantity + delta) }
          : i
      )
    );
  };

  const updateLocation = (itemId: string, locationId: string) => {
    const location = locations.find((l) => l.id === locationId);
    if (!location) return;
    setItems(
      items.map((i) =>
        i.id === itemId
          ? { ...i, locationId, locationName: location.name }
          : i
      )
    );
  };

  const removeItem = (itemId: string) => {
    setItems(items.filter((i) => i.id !== itemId));
  };

  const handleSubmit = async () => {
    if (items.length === 0) return;
    
    setIsSubmitting(true);
    try {
      for (const item of items) {
        await createTransaction.mutateAsync({
          tx_type: "CHECK_IN",
          product_id: item.product.id,
          qty: item.quantity,
          to_location_id: item.locationId,
          notes: notes || undefined,
        });
      }
      toast.success(`Successfully checked in ${items.length} product(s)`);
      setItems([]);
      setNotes("");
    } catch (error) {
      // Error is handled by the mutation
    } finally {
      setIsSubmitting(false);
    }
  };

  const totalItems = items.reduce((sum, i) => sum + i.quantity, 0);
  const isLoading = productsLoading || locationsLoading;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-success/10 text-success">
              <ArrowDownToLine className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Check In</h1>
              <p className="text-muted-foreground">Receive new stock into inventory</p>
            </div>
          </div>
        </div>
        <Badge variant="soft" className="text-base px-4 py-2">
          {totalItems} items
        </Badge>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left Panel - Scan & Add */}
        <div className="lg:col-span-2 space-y-6">
          {/* Scan Input */}
          <div className="rounded-xl border border-border bg-card p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold">Scan or Search</h3>
              <Button
                variant={isScanMode ? "default" : "outline"}
                size="sm"
                className="gap-2"
                onClick={() => setIsScanMode(!isScanMode)}
              >
                <Camera className="h-4 w-4" />
                Camera Scan
              </Button>
            </div>

            <form onSubmit={handleScanSubmit}>
              <div className="relative">
                <ScanBarcode className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Scan barcode or enter SKU/name..."
                  className={cn(
                    "pl-12 h-14 text-lg",
                    isScanMode && "ring-2 ring-primary/50 border-primary"
                  )}
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  autoFocus
                />
                {isScanMode && (
                  <div className="absolute right-4 top-1/2 -translate-y-1/2">
                    <span className="flex h-3 w-3">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-3 w-3 bg-primary"></span>
                    </span>
                  </div>
                )}
              </div>
            </form>

            {/* Quick Add Buttons */}
            <div className="mt-4">
              <p className="text-sm text-muted-foreground mb-2">Quick add (recent products):</p>
              <div className="flex flex-wrap gap-2">
                {products.slice(0, 5).map((product) => (
                  <Button
                    key={product.id}
                    variant="outline"
                    size="sm"
                    onClick={() => addItem(product)}
                  >
                    <Plus className="h-3 w-3 mr-1" />
                    {product.name}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          {/* Items List */}
          <div className="rounded-xl border border-border bg-card">
            <div className="border-b border-border px-6 py-4">
              <h3 className="font-semibold">Items to Receive</h3>
            </div>

            {items.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                <Package className="h-12 w-12 mb-4 opacity-50" />
                <p className="text-lg font-medium">No items added yet</p>
                <p className="text-sm">Scan a barcode or search for products to add</p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-4 px-6 py-4 hover:bg-muted/30 transition-colors"
                  >
                    {/* Thumbnail */}
                    <div className="h-12 w-12 shrink-0 rounded-lg bg-muted flex items-center justify-center">
                      {item.product.primary_image ? (
                        <img src={item.product.primary_image} alt="" className="h-full w-full object-cover rounded-lg" />
                      ) : (
                        <Package className="h-5 w-5 text-muted-foreground" />
                      )}
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{item.product.name}</p>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <code className="bg-muted px-1.5 py-0.5 rounded text-xs">
                          {item.product.sku || "No SKU"}
                        </code>
                        <span>→</span>
                        <Select value={item.locationId} onValueChange={(v) => updateLocation(item.id, v)}>
                          <SelectTrigger className="h-6 w-auto text-xs border-0 bg-transparent p-0">
                            <span className="flex items-center gap-1">
                              <MapPin className="h-3 w-3" />
                              {item.locationName}
                            </span>
                          </SelectTrigger>
                          <SelectContent>
                            {locations.map((loc) => (
                              <SelectItem key={loc.id} value={loc.id}>{loc.name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* Quantity Controls */}
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="iconSm"
                        onClick={() => updateQuantity(item.id, -1)}
                      >
                        <Minus className="h-3 w-3" />
                      </Button>
                      <Input
                        type="number"
                        value={item.quantity}
                        onChange={(e) =>
                          setItems(
                            items.map((i) =>
                              i.id === item.id
                                ? { ...i, quantity: Math.max(1, parseInt(e.target.value) || 1) }
                                : i
                            )
                          )
                        }
                        className="w-16 text-center"
                      />
                      <Button
                        variant="outline"
                        size="iconSm"
                        onClick={() => updateQuantity(item.id, 1)}
                      >
                        <Plus className="h-3 w-3" />
                      </Button>
                    </div>

                    {/* Remove */}
                    <Button
                      variant="ghost"
                      size="iconSm"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => removeItem(item.id)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Panel - Details & Submit */}
        <div className="space-y-6">
          {/* Destination Location */}
          <div className="rounded-xl border border-border bg-card p-6">
            <h3 className="font-semibold mb-4">Default Destination</h3>
            <div className="space-y-4">
              <div>
                <Label htmlFor="location">Location</Label>
                <Select value={selectedLocation} onValueChange={setSelectedLocation}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue placeholder="Select location..." />
                  </SelectTrigger>
                  <SelectContent>
                    {locations.map((location) => (
                      <SelectItem key={location.id} value={location.id}>
                        <div className="flex items-center gap-2">
                          <MapPin className="h-3 w-3" />
                          {location.name}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground mt-1">
                  Applied to new items. Change per-item above.
                </p>
              </div>
            </div>
          </div>

          {/* Notes */}
          <div className="rounded-xl border border-border bg-card p-6">
            <h3 className="font-semibold mb-4">Additional Info</h3>
            <div className="space-y-4">
              <div>
                <Label htmlFor="supplier">Supplier (Optional)</Label>
                <Select value={selectedSupplier} onValueChange={setSelectedSupplier}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue placeholder="Select supplier..." />
                  </SelectTrigger>
                  <SelectContent>
                    {suppliers.map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="notes">Notes</Label>
                <Textarea
                  id="notes"
                  placeholder="Add any notes about this delivery..."
                  className="mt-1.5"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Submit */}
          <div className="rounded-xl border border-border bg-card p-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Total Products</span>
                <span className="font-medium">{items.length}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Total Quantity</span>
                <span className="font-medium">{totalItems}</span>
              </div>
              <hr className="border-border" />
              <Button
                className="w-full gap-2"
                size="lg"
                disabled={items.length === 0 || isSubmitting}
                onClick={handleSubmit}
              >
                {isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                {isSubmitting ? "Processing..." : "Complete Check In"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
