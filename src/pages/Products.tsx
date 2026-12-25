import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, Search, Filter, MoreHorizontal, Package, Edit, Trash2, Eye, Download, ScanBarcode, Loader2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useProducts, useCreateProduct, useDeleteProduct, Product } from "@/hooks/useProducts";
import { useCategories } from "@/hooks/useCategories";
import { useFlatLocations } from "@/hooks/useLocations";
import { useAuth } from "@/contexts/AuthContext";
import { BarcodeScanner } from "@/components/scanner/BarcodeScanner";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

function getStockStatus(quantity: number, reorderLevel: number) {
  if (reorderLevel === 0) return { label: "In Stock", variant: "stockHigh" as const };
  if (quantity <= reorderLevel * 0.25) return { label: "Critical", variant: "stockLow" as const };
  if (quantity <= reorderLevel) return { label: "Low", variant: "stockMedium" as const };
  return { label: "In Stock", variant: "stockHigh" as const };
}

export default function Products() {
  const { currentOrg } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [viewingProduct, setViewingProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  
  // Form state
  const [formName, setFormName] = useState("");
  const [formSku, setFormSku] = useState("");
  const [formBarcode, setFormBarcode] = useState("");
  const [formCategoryId, setFormCategoryId] = useState<string>("");
  const [formLocationId, setFormLocationId] = useState<string>("");
  const [formCostPrice, setFormCostPrice] = useState("");
  const [formSellingPrice, setFormSellingPrice] = useState("");
  const [formReorderLevel, setFormReorderLevel] = useState("");
  const [formUnit, setFormUnit] = useState("pcs");
  
  const { data: products = [], isLoading } = useProducts();
  const { data: categories = [] } = useCategories();
  const { data: locations = [] } = useFlatLocations();
  const createProduct = useCreateProduct();
  const deleteProduct = useDeleteProduct();

  // Handle URL query params for actions
  useEffect(() => {
    const action = searchParams.get("action");
    if (action === "add") {
      handleOpenCreate();
      setSearchParams({});
    } else if (action === "scan") {
      setScannerOpen(true);
      setSearchParams({});
    }
  }, [searchParams]);

  const filteredProducts = products.filter(
    (product) =>
      product.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (product.sku?.toLowerCase() || "").includes(searchQuery.toLowerCase()) ||
      (product.barcode_value || "").includes(searchQuery)
  );

  const toggleSelectAll = () => {
    if (selectedProducts.length === filteredProducts.length) {
      setSelectedProducts([]);
    } else {
      setSelectedProducts(filteredProducts.map((p) => p.id));
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedProducts((prev) => prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]);
  };

  const handleBarcodeScan = (barcode: string) => {
    setSearchQuery(barcode);
  };

  const resetForm = () => {
    setFormName("");
    setFormSku("");
    setFormBarcode("");
    setFormCategoryId("");
    setFormLocationId("");
    setFormCostPrice("");
    setFormSellingPrice("");
    setFormReorderLevel("");
    setFormUnit("pcs");
  };

  const handleOpenCreate = () => {
    setEditingProduct(null);
    resetForm();
    setDialogOpen(true);
  };

  const handleOpenEdit = (product: Product) => {
    setEditingProduct(product);
    setFormName(product.name);
    setFormSku(product.sku || "");
    setFormBarcode(product.barcode_value || "");
    setFormCategoryId(product.category_id || "");
    setFormLocationId(product.default_location_id || "");
    setFormCostPrice(product.cost_price?.toString() || "");
    setFormSellingPrice(product.selling_price?.toString() || "");
    setFormReorderLevel(product.reorder_level?.toString() || "");
    setFormUnit(product.unit || "pcs");
    setDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setDialogOpen(false);
    setEditingProduct(null);
    resetForm();
  };

  const handleSave = async () => {
    if (!formName.trim() || !currentOrg) return;
    
    try {
      if (editingProduct) {
        // Update existing product
        const { error } = await supabase
          .from("products")
          .update({
            name: formName.trim(),
            sku: formSku.trim() || null,
            barcode_value: formBarcode.trim() || null,
            category_id: formCategoryId || null,
            default_location_id: formLocationId || null,
            cost_price: formCostPrice ? parseFloat(formCostPrice) : null,
            selling_price: formSellingPrice ? parseFloat(formSellingPrice) : null,
            reorder_level: formReorderLevel ? parseInt(formReorderLevel) : null,
            unit: formUnit || "pcs",
          })
          .eq("id", editingProduct.id);
        
        if (error) throw error;
        toast.success("Product updated successfully");
        queryClient.invalidateQueries({ queryKey: ["products"] });
      } else {
        // Create new product
        await createProduct.mutateAsync({
          name: formName.trim(),
          sku: formSku.trim() || undefined,
          barcode_value: formBarcode.trim() || undefined,
          category_id: formCategoryId || undefined,
          cost_price: formCostPrice ? parseFloat(formCostPrice) : undefined,
          selling_price: formSellingPrice ? parseFloat(formSellingPrice) : undefined,
          reorder_level: formReorderLevel ? parseInt(formReorderLevel) : undefined,
        });
      }
      handleCloseDialog();
    } catch (error: any) {
      toast.error(error.message || "Failed to save product");
    }
  };

  const handleDelete = async () => {
    if (!deletingProduct) return;
    try {
      await deleteProduct.mutateAsync(deletingProduct.id);
      setDeletingProduct(null);
    } catch (error) {
      // Error is handled by the mutation
    }
  };

  const handleBulkDelete = async () => {
    try {
      for (const id of selectedProducts) {
        await deleteProduct.mutateAsync(id);
      }
      setSelectedProducts([]);
      setBulkDeleteOpen(false);
      toast.success(`Deleted ${selectedProducts.length} products`);
    } catch (error: any) {
      toast.error("Failed to delete some products");
    }
  };

  // Show error if no organization is selected
  if (!currentOrg) {
    return (
      <div className="space-y-6 animate-fade-in">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Products</h1>
          <p className="text-muted-foreground">Manage your product catalog and inventory</p>
        </div>
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>No Organization Selected</AlertTitle>
          <AlertDescription>
            Please select or create an organization in Settings to manage products.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Products</h1>
          <p className="text-muted-foreground">Manage your product catalog and inventory</p>
        </div>
        <Button className="gap-2" onClick={handleOpenCreate}>
          <Plus className="h-4 w-4" />
          Add Product
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search by name, SKU, or barcode..." className="pl-9" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="gap-2" onClick={() => setScannerOpen(true)}>
            <ScanBarcode className="h-4 w-4" />Scan
          </Button>
          <Button variant="outline" className="gap-2"><Filter className="h-4 w-4" />Filters</Button>
          <Button variant="outline" className="gap-2"><Download className="h-4 w-4" />Export</Button>
        </div>
      </div>

      {selectedProducts.length > 0 && (
        <div className="flex items-center gap-4 rounded-lg bg-muted/50 px-4 py-3">
          <span className="text-sm font-medium">{selectedProducts.length} selected</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm">Print Labels</Button>
            <Button variant="softDestructive" size="sm" onClick={() => setBulkDeleteOpen(true)}>Delete</Button>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className="w-12"><Checkbox checked={selectedProducts.length === filteredProducts.length && filteredProducts.length > 0} onCheckedChange={toggleSelectAll} /></TableHead>
              <TableHead className="w-16">Image</TableHead>
              <TableHead>Product</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead>Category</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead className="w-12"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredProducts.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center py-12">
                  <div className="flex flex-col items-center">
                    <Package className="h-12 w-12 mb-4 text-muted-foreground opacity-50" />
                    <p className="text-lg font-medium text-muted-foreground">
                      {products.length === 0 ? "No products yet" : "No products match your search"}
                    </p>
                    <p className="text-sm text-muted-foreground mb-4">
                      {products.length === 0 ? "Add your first product to get started" : "Try a different search term"}
                    </p>
                    {products.length === 0 && (
                      <Button onClick={handleOpenCreate}>
                        <Plus className="h-4 w-4 mr-2" />
                        Add Product
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredProducts.map((product) => {
                const status = getStockStatus(product.total_qty || 0, product.reorder_level || 0);
                return (
                  <TableRow key={product.id} className="group">
                    <TableCell><Checkbox checked={selectedProducts.includes(product.id)} onCheckedChange={() => toggleSelect(product.id)} /></TableCell>
                    <TableCell>
                      <div className="h-10 w-10 rounded-lg bg-muted flex items-center justify-center overflow-hidden">
                        {product.primary_image ? <img src={product.primary_image} alt={product.name} className="h-full w-full object-cover" /> : <Package className="h-4 w-4 text-muted-foreground" />}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div><p className="font-medium">{product.name}</p><p className="text-xs text-muted-foreground">{product.default_location?.name || "No location"}</p></div>
                    </TableCell>
                    <TableCell><code className="text-xs bg-muted px-1.5 py-0.5 rounded">{product.sku || "—"}</code></TableCell>
                    <TableCell>{product.category ? <Badge variant="outline">{product.category.name}</Badge> : <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="text-right font-medium">{product.total_qty || 0}</TableCell>
                    <TableCell><Badge variant={status.variant}>{status.label}</Badge></TableCell>
                    <TableCell className="text-right font-medium">${(product.selling_price || 0).toFixed(2)}</TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button variant="ghost" size="iconSm" className="opacity-0 group-hover:opacity-100 transition-opacity"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setViewingProduct(product)}><Eye className="mr-2 h-4 w-4" />View Details</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleOpenEdit(product)}><Edit className="mr-2 h-4 w-4" />Edit Product</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-destructive" onClick={() => setDeletingProduct(product)}><Trash2 className="mr-2 h-4 w-4" />Delete</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
        <div className="flex items-center justify-between border-t border-border px-4 py-3">
          <p className="text-sm text-muted-foreground">Showing {filteredProducts.length} of {products.length} products</p>
        </div>
      </div>

      <BarcodeScanner isOpen={scannerOpen} onClose={() => setScannerOpen(false)} onScan={handleBarcodeScan} />

      {/* Create/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => !open && handleCloseDialog()}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingProduct ? "Edit Product" : "Add Product"}</DialogTitle>
            <DialogDescription>
              {editingProduct ? "Update the product details." : "Add a new product to your inventory."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4 max-h-[60vh] overflow-y-auto">
            <div>
              <Label htmlFor="name">Name *</Label>
              <Input
                id="name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Product name"
                className="mt-1.5"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="sku">SKU</Label>
                <Input
                  id="sku"
                  value={formSku}
                  onChange={(e) => setFormSku(e.target.value)}
                  placeholder="e.g., PROD-001"
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label htmlFor="barcode">Barcode</Label>
                <Input
                  id="barcode"
                  value={formBarcode}
                  onChange={(e) => setFormBarcode(e.target.value)}
                  placeholder="Barcode value"
                  className="mt-1.5"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="category">Category</Label>
                <Select value={formCategoryId} onValueChange={setFormCategoryId}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((cat) => (
                      <SelectItem key={cat.id} value={cat.id}>{cat.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="location">Default Location</Label>
                <Select value={formLocationId} onValueChange={setFormLocationId}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue placeholder="Select location" />
                  </SelectTrigger>
                  <SelectContent>
                    {locations.map((loc) => (
                      <SelectItem key={loc.id} value={loc.id}>{loc.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="costPrice">Cost Price</Label>
                <Input
                  id="costPrice"
                  type="number"
                  step="0.01"
                  value={formCostPrice}
                  onChange={(e) => setFormCostPrice(e.target.value)}
                  placeholder="0.00"
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label htmlFor="sellingPrice">Selling Price</Label>
                <Input
                  id="sellingPrice"
                  type="number"
                  step="0.01"
                  value={formSellingPrice}
                  onChange={(e) => setFormSellingPrice(e.target.value)}
                  placeholder="0.00"
                  className="mt-1.5"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="reorderLevel">Reorder Level</Label>
                <Input
                  id="reorderLevel"
                  type="number"
                  value={formReorderLevel}
                  onChange={(e) => setFormReorderLevel(e.target.value)}
                  placeholder="10"
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label htmlFor="unit">Unit</Label>
                <Select value={formUnit} onValueChange={setFormUnit}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pcs">Pieces</SelectItem>
                    <SelectItem value="kg">Kilograms</SelectItem>
                    <SelectItem value="g">Grams</SelectItem>
                    <SelectItem value="l">Liters</SelectItem>
                    <SelectItem value="ml">Milliliters</SelectItem>
                    <SelectItem value="m">Meters</SelectItem>
                    <SelectItem value="box">Boxes</SelectItem>
                    <SelectItem value="pack">Packs</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={handleCloseDialog}>
              Cancel
            </Button>
            <Button 
              onClick={handleSave} 
              disabled={!formName.trim() || createProduct.isPending}
            >
              {createProduct.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : editingProduct ? "Save Changes" : "Add Product"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Details Dialog */}
      <Dialog open={!!viewingProduct} onOpenChange={(open) => !open && setViewingProduct(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{viewingProduct?.name}</DialogTitle>
            <DialogDescription>Product details and stock information</DialogDescription>
          </DialogHeader>
          {viewingProduct && (
            <div className="space-y-4 py-4">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-muted-foreground">SKU</p>
                  <p className="font-medium">{viewingProduct.sku || "—"}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Barcode</p>
                  <p className="font-medium">{viewingProduct.barcode_value || "—"}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Category</p>
                  <p className="font-medium">{viewingProduct.category?.name || "—"}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Location</p>
                  <p className="font-medium">{viewingProduct.default_location?.name || "—"}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Current Stock</p>
                  <p className="font-medium">{viewingProduct.total_qty || 0} {viewingProduct.unit}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Reorder Level</p>
                  <p className="font-medium">{viewingProduct.reorder_level || 0}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Cost Price</p>
                  <p className="font-medium">${(viewingProduct.cost_price || 0).toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Selling Price</p>
                  <p className="font-medium">${(viewingProduct.selling_price || 0).toFixed(2)}</p>
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setViewingProduct(null)}>Close</Button>
            <Button onClick={() => { setViewingProduct(null); handleOpenEdit(viewingProduct!); }}>Edit Product</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deletingProduct} onOpenChange={(open) => !open && setDeletingProduct(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Product</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{deletingProduct?.name}"? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction 
              onClick={handleDelete} 
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteProduct.isPending}
            >
              {deleteProduct.isPending ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk Delete Confirmation */}
      <AlertDialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selectedProducts.length} Products</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete {selectedProducts.length} products? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction 
              onClick={handleBulkDelete} 
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete All
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
