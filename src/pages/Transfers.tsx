import { useState } from "react";
import { ArrowLeftRight, Plus, Search, Clock, Check, Truck, MoreHorizontal, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useTransfers, useCreateTransfer } from "@/hooks/useTransfers";
import { useProducts } from "@/hooks/useProducts";
import { useFlatLocations } from "@/hooks/useLocations";
import { format } from "date-fns";

export default function Transfers() {
  const [searchQuery, setSearchQuery] = useState("");
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState("");
  const [selectedFromLocation, setSelectedFromLocation] = useState("");
  const [selectedToLocation, setSelectedToLocation] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [notes, setNotes] = useState("");

  const { data: transfers = [], isLoading } = useTransfers();
  const { data: products = [] } = useProducts();
  const { data: locations = [] } = useFlatLocations();
  const createTransfer = useCreateTransfer();

  const handleCreate = async () => {
    if (!selectedProduct || !selectedFromLocation || !selectedToLocation) return;
    
    await createTransfer.mutateAsync({
      product_id: selectedProduct,
      qty: parseInt(quantity) || 1,
      from_location_id: selectedFromLocation,
      to_location_id: selectedToLocation,
      notes: notes || undefined,
    });
    
    setCreateDialogOpen(false);
    resetForm();
  };

  const resetForm = () => {
    setSelectedProduct("");
    setSelectedFromLocation("");
    setSelectedToLocation("");
    setQuantity("1");
    setNotes("");
  };

  const filteredTransfers = transfers.filter((t) =>
    t.product?.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    t.from_location?.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    t.to_location?.name?.toLowerCase().includes(searchQuery.toLowerCase())
  );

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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-warning/10 text-warning">
              <ArrowLeftRight className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Transfers</h1>
              <p className="text-muted-foreground">
                Move inventory between locations
              </p>
            </div>
          </div>
        </div>
        <Button className="gap-2" onClick={() => setCreateDialogOpen(true)}>
          <Plus className="h-4 w-4" />
          New Transfer
        </Button>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search transfers..."
          className="pl-9"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>

      {/* Transfers Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {filteredTransfers.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
            <ArrowLeftRight className="h-12 w-12 mb-4 opacity-50" />
            <p className="text-lg font-medium">No transfers found</p>
            <p className="text-sm">Create a transfer to move stock between locations</p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead>Product</TableHead>
                <TableHead>From</TableHead>
                <TableHead>To</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead>Notes</TableHead>
                <TableHead>Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredTransfers.map((transfer) => (
                <TableRow key={transfer.id} className="group">
                  <TableCell>
                    <div>
                      <p className="font-medium">{transfer.product?.name || "Unknown"}</p>
                      <code className="text-xs text-muted-foreground">{transfer.product?.sku}</code>
                    </div>
                  </TableCell>
                  <TableCell className="font-medium">{transfer.from_location?.name || "—"}</TableCell>
                  <TableCell className="font-medium">{transfer.to_location?.name || "—"}</TableCell>
                  <TableCell className="text-right">{transfer.qty}</TableCell>
                  <TableCell className="max-w-[200px] truncate text-muted-foreground">
                    {transfer.notes || "—"}
                  </TableCell>
                  <TableCell>
                    <p className="text-sm">{format(new Date(transfer.created_at), "MMM d, yyyy")}</p>
                    <p className="text-xs text-muted-foreground">{format(new Date(transfer.created_at), "h:mm a")}</p>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {/* Create Dialog */}
      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New Transfer</DialogTitle>
            <DialogDescription>Move inventory from one location to another.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label htmlFor="product">Product</Label>
              <Select value={selectedProduct} onValueChange={setSelectedProduct}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue placeholder="Select product..." />
                </SelectTrigger>
                <SelectContent>
                  {products.filter(p => (p.total_qty || 0) > 0).map((product) => (
                    <SelectItem key={product.id} value={product.id}>
                      {product.name} ({product.total_qty} in stock)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="from">From Location</Label>
                <Select value={selectedFromLocation} onValueChange={setSelectedFromLocation}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue placeholder="Select..." />
                  </SelectTrigger>
                  <SelectContent>
                    {locations.map((loc) => (
                      <SelectItem key={loc.id} value={loc.id}>{loc.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="to">To Location</Label>
                <Select value={selectedToLocation} onValueChange={setSelectedToLocation}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue placeholder="Select..." />
                  </SelectTrigger>
                  <SelectContent>
                    {locations.filter(l => l.id !== selectedFromLocation).map((loc) => (
                      <SelectItem key={loc.id} value={loc.id}>{loc.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="qty">Quantity</Label>
              <Input
                id="qty"
                type="number"
                min="1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="mt-1.5"
              />
            </div>
            <div>
              <Label htmlFor="notes">Notes (Optional)</Label>
              <Textarea
                id="notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add notes about this transfer..."
                className="mt-1.5"
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setCreateDialogOpen(false); resetForm(); }}>
              Cancel
            </Button>
            <Button 
              onClick={handleCreate} 
              disabled={!selectedProduct || !selectedFromLocation || !selectedToLocation || createTransfer.isPending}
            >
              {createTransfer.isPending ? "Creating..." : "Create Transfer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
