import { useState } from "react";
import {
  ArrowUpFromLine,
  ScanBarcode,
  Plus,
  Minus,
  MapPin,
  Package,
  Camera,
  X,
  Check,
  AlertCircle,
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
import { toast } from "sonner";

interface CheckOutItem {
  id: string;
  product: Product;
  quantity: number;
  availableQty: number;
  fromLocationId: string;
  fromLocationName: string;
}

export default function CheckOut() {
  const [items, setItems] = useState<CheckOutItem[]>([]);
  const [scanInput, setScanInput] = useState("");
  const [notes, setNotes] = useState("");
  const [recipient, setRecipient] = useState("");
  const [isScanMode, setIsScanMode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { data: products = [], isLoading: productsLoading } = useProducts();
  const { data: locations = [], isLoading: locationsLoading } = useFlatLocations();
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
      if (existingItem.quantity < existingItem.availableQty) {
        setItems(
          items.map((i) =>
            i.product.id === product.id
              ? { ...i, quantity: i.quantity + 1 }
              : i
          )
        );
      } else {
        toast.error("Maximum available quantity reached");
      }
    } else {
      const location = locations[0];
      if (!location) {
        toast.error("No locations available");
        return;
      }
      setItems([
        ...items,
        {
          id: `item-${Date.now()}`,
          product,
          quantity: 1,
          availableQty: product.total_qty || 0,
          fromLocationId: location.id,
          fromLocationName: location.name,
        },
      ]);
    }
  };

  const updateQuantity = (itemId: string, delta: number) => {
    setItems(
      items.map((i) => {
        if (i.id !== itemId) return i;
        const newQty = i.quantity + delta;
        return {
          ...i,
          quantity: Math.max(1, Math.min(newQty, i.availableQty)),
        };
      })
    );
  };

  const updateLocation = (itemId: string, locationId: string) => {
    const location = locations.find((l) => l.id === locationId);
    if (!location) return;
    setItems(
      items.map((i) =>
        i.id === itemId
          ? { ...i, fromLocationId: locationId, fromLocationName: location.name }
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
          tx_type: "CHECK_OUT",
          product_id: item.product.id,
          qty: item.quantity,
          from_location_id: item.fromLocationId,
          notes: notes ? `${recipient ? `Recipient: ${recipient}. ` : ""}${notes}` : recipient ? `Recipient: ${recipient}` : undefined,
        });
      }
      toast.success(`Successfully checked out ${items.length} product(s)`);
      setItems([]);
      setNotes("");
      setRecipient("");
    } catch (error) {
      // Error is handled by the mutation
    } finally {
      setIsSubmitting(false);
    }
  };

  const totalItems = items.reduce((sum, i) => sum + i.quantity, 0);
  const hasOverstock = items.some((i) => i.quantity > i.availableQty);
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
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-info/10 text-info">
              <ArrowUpFromLine className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Check Out</h1>
              <p className="text-muted-foreground">Issue stock from inventory</p>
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
                  placeholder="Scan barcode or enter SKU..."
                  className={cn(
                    "pl-12 h-14 text-lg",
                    isScanMode && "ring-2 ring-info/50 border-info"
                  )}
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  autoFocus
                />
                {isScanMode && (
                  <div className="absolute right-4 top-1/2 -translate-y-1/2">
                    <span className="flex h-3 w-3">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-info opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-3 w-3 bg-info"></span>
                    </span>
                  </div>
                )}
              </div>
            </form>

            {/* Quick Add Buttons */}
            <div className="mt-4">
              <p className="text-sm text-muted-foreground mb-2">Quick add (in stock):</p>
              <div className="flex flex-wrap gap-2">
                {products.filter(p => (p.total_qty || 0) > 0).slice(0, 5).map((product) => (
                  <Button
                    key={product.id}
                    variant="outline"
                    size="sm"
                    onClick={() => addItem(product)}
                  >
                    <Plus className="h-3 w-3 mr-1" />
                    {product.name}
                    <Badge variant="outline" className="ml-2 text-xs">
                      {product.total_qty || 0}
                    </Badge>
                  </Button>
                ))}
              </div>
            </div>
          </div>

          {/* Items List */}
          <div className="rounded-xl border border-border bg-card">
            <div className="border-b border-border px-6 py-4">
              <h3 className="font-semibold">Items to Issue</h3>
            </div>

            {items.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                <Package className="h-12 w-12 mb-4 opacity-50" />
                <p className="text-lg font-medium">No items added yet</p>
                <p className="text-sm">Scan a barcode or search for products to add</p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {items.map((item) => {
                  const isOverStock = item.quantity > item.availableQty;
                  return (
                    <div
                      key={item.id}
                      className={cn(
                        "flex items-center gap-4 px-6 py-4 hover:bg-muted/30 transition-colors",
                        isOverStock && "bg-destructive/5"
                      )}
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
                          <span>from</span>
                          <Select value={item.fromLocationId} onValueChange={(v) => updateLocation(item.id, v)}>
                            <SelectTrigger className="h-6 w-auto text-xs border-0 bg-transparent p-0">
                              <span className="flex items-center gap-1">
                                <MapPin className="h-3 w-3" />
                                {item.fromLocationName}
                              </span>
                            </SelectTrigger>
                            <SelectContent>
                              {locations.map((loc) => (
                                <SelectItem key={loc.id} value={loc.id}>{loc.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        {isOverStock && (
                          <p className="text-xs text-destructive flex items-center gap-1 mt-1">
                            <AlertCircle className="h-3 w-3" />
                            Only {item.availableQty} available
                          </p>
                        )}
                      </div>

                      {/* Available Stock */}
                      <Badge variant={item.availableQty > 10 ? "softSuccess" : "softWarning"}>
                        {item.availableQty} available
                      </Badge>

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
                          onChange={(e) => {
                            const val = parseInt(e.target.value) || 1;
                            setItems(
                              items.map((i) =>
                                i.id === item.id
                                  ? { ...i, quantity: Math.max(1, Math.min(val, i.availableQty)) }
                                  : i
                              )
                            );
                          }}
                          className={cn(
                            "w-16 text-center",
                            isOverStock && "border-destructive text-destructive"
                          )}
                        />
                        <Button
                          variant="outline"
                          size="iconSm"
                          onClick={() => updateQuantity(item.id, 1)}
                          disabled={item.quantity >= item.availableQty}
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
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Panel - Details & Submit */}
        <div className="space-y-6">
          {/* Recipient */}
          <div className="rounded-xl border border-border bg-card p-6">
            <h3 className="font-semibold mb-4">Recipient</h3>
            <div className="space-y-4">
              <div>
                <Label htmlFor="recipient">Customer / Department</Label>
                <Input
                  id="recipient"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                  placeholder="e.g., Production Dept, John Smith"
                  className="mt-1.5"
                />
              </div>
            </div>
          </div>

          {/* Notes */}
          <div className="rounded-xl border border-border bg-card p-6">
            <h3 className="font-semibold mb-4">Notes</h3>
            <Textarea
              placeholder="Add any notes about this checkout..."
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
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
                disabled={items.length === 0 || hasOverstock || isSubmitting}
                onClick={handleSubmit}
              >
                {isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                {isSubmitting ? "Processing..." : "Complete Check Out"}
              </Button>
              {hasOverstock && (
                <p className="text-xs text-destructive text-center flex items-center justify-center gap-1">
                  <AlertCircle className="h-3 w-3" />
                  Adjust quantities to available stock
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
