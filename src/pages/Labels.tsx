import { useState } from "react";
import { Printer, QrCode, Barcode, Package, MapPin, Download, Settings2, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

const products = [
  { id: "1", name: "Widget Pro X500", sku: "WDG-PRO-X500", barcode: "8901234567890" },
  { id: "2", name: "USB-C Cable 2m", sku: "USB-C-2M-BLK", barcode: "8901234567891" },
  { id: "3", name: "LED Bulb 10W Warm", sku: "LED-10W-WW", barcode: "8901234567892" },
  { id: "4", name: "Screw Set M4 100pc", sku: "SCR-M4-100", barcode: "8901234567893" },
  { id: "5", name: "Packaging Box Large", sku: "BOX-LG-50", barcode: "8901234567894" },
];

const locations = [
  { id: "1", name: "Warehouse A / Rack 1 / Shelf 1", code: "A-R1-S1" },
  { id: "2", name: "Warehouse A / Rack 2 / Bin 1", code: "A-R2-B1" },
  { id: "3", name: "Warehouse B / Aisle 1", code: "B-A1" },
  { id: "4", name: "Home Office / Desk Drawer", code: "HO-DD" },
];

const labelSizes = [
  { id: "small", name: "Small (50x25mm)", width: 50, height: 25 },
  { id: "medium", name: "Medium (70x30mm)", width: 70, height: 30 },
  { id: "large", name: "Large (100x50mm)", width: 100, height: 50 },
  { id: "a4-sheet", name: "A4 Sheet (30 labels)", width: 210, height: 297 },
];

export default function Labels() {
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [selectedLocations, setSelectedLocations] = useState<string[]>([]);
  const [labelSize, setLabelSize] = useState("medium");
  const [barcodeType, setBarcodeType] = useState("code128");
  const [activeTab, setActiveTab] = useState("products");

  const toggleProduct = (id: string) => {
    setSelectedProducts((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const toggleLocation = (id: string) => {
    setSelectedLocations((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const selectedCount = activeTab === "products" ? selectedProducts.length : selectedLocations.length;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-orange-500/10 text-orange-500">
              <Printer className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Label Center</h1>
              <p className="text-muted-foreground">
                Generate and print barcode labels
              </p>
            </div>
          </div>
        </div>
        <Button className="gap-2" disabled={selectedCount === 0}>
          <Download className="h-4 w-4" />
          Generate PDF ({selectedCount})
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left Panel - Selection */}
        <div className="lg:col-span-2">
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="mb-4">
              <TabsTrigger value="products" className="gap-2">
                <Package className="h-4 w-4" />
                Products
              </TabsTrigger>
              <TabsTrigger value="locations" className="gap-2">
                <MapPin className="h-4 w-4" />
                Locations
              </TabsTrigger>
            </TabsList>

            <TabsContent value="products">
              <div className="rounded-xl border border-border bg-card">
                <div className="border-b border-border px-4 py-3 flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">
                    {selectedProducts.length} selected
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setSelectedProducts(
                        selectedProducts.length === products.length
                          ? []
                          : products.map((p) => p.id)
                      )
                    }
                  >
                    {selectedProducts.length === products.length ? "Deselect All" : "Select All"}
                  </Button>
                </div>
                <div className="divide-y divide-border">
                  {products.map((product) => (
                    <div
                      key={product.id}
                      className={cn(
                        "flex items-center gap-4 px-4 py-3 cursor-pointer hover:bg-muted/30 transition-colors",
                        selectedProducts.includes(product.id) && "bg-primary/5"
                      )}
                      onClick={() => toggleProduct(product.id)}
                    >
                      <Checkbox
                        checked={selectedProducts.includes(product.id)}
                        onCheckedChange={() => toggleProduct(product.id)}
                      />
                      <div className="h-10 w-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                        <Package className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium truncate">{product.name}</p>
                        <p className="text-xs text-muted-foreground">
                          SKU: {product.sku}
                        </p>
                      </div>
                      <code className="text-xs bg-muted px-2 py-1 rounded">
                        {product.barcode}
                      </code>
                    </div>
                  ))}
                </div>
              </div>
            </TabsContent>

            <TabsContent value="locations">
              <div className="rounded-xl border border-border bg-card">
                <div className="border-b border-border px-4 py-3 flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">
                    {selectedLocations.length} selected
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setSelectedLocations(
                        selectedLocations.length === locations.length
                          ? []
                          : locations.map((l) => l.id)
                      )
                    }
                  >
                    {selectedLocations.length === locations.length ? "Deselect All" : "Select All"}
                  </Button>
                </div>
                <div className="divide-y divide-border">
                  {locations.map((location) => (
                    <div
                      key={location.id}
                      className={cn(
                        "flex items-center gap-4 px-4 py-3 cursor-pointer hover:bg-muted/30 transition-colors",
                        selectedLocations.includes(location.id) && "bg-primary/5"
                      )}
                      onClick={() => toggleLocation(location.id)}
                    >
                      <Checkbox
                        checked={selectedLocations.includes(location.id)}
                        onCheckedChange={() => toggleLocation(location.id)}
                      />
                      <div className="h-10 w-10 rounded-lg bg-info/10 flex items-center justify-center shrink-0">
                        <MapPin className="h-4 w-4 text-info" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium truncate">{location.name}</p>
                      </div>
                      <code className="text-xs bg-muted px-2 py-1 rounded">
                        {location.code}
                      </code>
                    </div>
                  ))}
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>

        {/* Right Panel - Settings & Preview */}
        <div className="space-y-6">
          {/* Label Settings */}
          <div className="rounded-xl border border-border bg-card p-6">
            <div className="flex items-center gap-2 mb-4">
              <Settings2 className="h-4 w-4" />
              <h3 className="font-semibold">Label Settings</h3>
            </div>
            
            <div className="space-y-4">
              <div>
                <Label>Label Size</Label>
                <Select value={labelSize} onValueChange={setLabelSize}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {labelSizes.map((size) => (
                      <SelectItem key={size.id} value={size.id}>
                        {size.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label>Barcode Type</Label>
                <Select value={barcodeType} onValueChange={setBarcodeType}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="code128">
                      <div className="flex items-center gap-2">
                        <Barcode className="h-4 w-4" />
                        Code 128
                      </div>
                    </SelectItem>
                    <SelectItem value="qrcode">
                      <div className="flex items-center gap-2">
                        <QrCode className="h-4 w-4" />
                        QR Code
                      </div>
                    </SelectItem>
                    <SelectItem value="ean13">
                      <div className="flex items-center gap-2">
                        <Barcode className="h-4 w-4" />
                        EAN-13
                      </div>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-2">
                <Checkbox id="include-name" defaultChecked />
                <Label htmlFor="include-name" className="text-sm font-normal">
                  Include product/location name
                </Label>
              </div>

              <div className="flex items-center gap-2">
                <Checkbox id="include-sku" defaultChecked />
                <Label htmlFor="include-sku" className="text-sm font-normal">
                  Include SKU/code
                </Label>
              </div>
            </div>
          </div>

          {/* Preview */}
          <div className="rounded-xl border border-border bg-card p-6">
            <h3 className="font-semibold mb-4">Label Preview</h3>
            <div className="border-2 border-dashed border-border rounded-lg p-4 bg-muted/30 flex flex-col items-center justify-center min-h-[160px]">
              {selectedCount > 0 ? (
                <>
                  <div className="bg-background rounded-lg p-4 shadow-sm border border-border text-center">
                    <div className="w-32 h-8 bg-foreground/10 rounded mb-2 flex items-center justify-center">
                      {barcodeType === "qrcode" ? (
                        <QrCode className="h-6 w-6 text-foreground/40" />
                      ) : (
                        <Barcode className="h-6 w-6 text-foreground/40" />
                      )}
                    </div>
                    <p className="text-xs font-medium">Widget Pro X500</p>
                    <p className="text-[10px] text-muted-foreground">WDG-PRO-X500</p>
                  </div>
                  <p className="text-xs text-muted-foreground mt-3">
                    {selectedCount} label{selectedCount > 1 ? "s" : ""} ready to print
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Select items to preview labels
                </p>
              )}
            </div>
          </div>

          {/* Generate Button */}
          <Button className="w-full gap-2" size="lg" disabled={selectedCount === 0}>
            <Printer className="h-4 w-4" />
            Generate & Download PDF
          </Button>
        </div>
      </div>
    </div>
  );
}
