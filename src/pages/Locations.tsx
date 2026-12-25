import { useState } from "react";
import {
  Plus,
  Search,
  ChevronRight,
  ChevronDown,
  MapPin,
  Warehouse,
  Package,
  MoreHorizontal,
  Edit,
  Trash2,
  Printer,
  FolderOpen,
  Home,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { useLocations, useFlatLocations, useCreateLocation, useUpdateLocation, useDeleteLocation, Location } from "@/hooks/useLocations";
import { useAuth } from "@/contexts/AuthContext";
import { Database } from "@/integrations/supabase/types";

type LocationType = Database["public"]["Enums"]["location_type"];

const locationTypes: LocationType[] = ["WAREHOUSE", "ROOM", "AISLE", "RACK", "SHELF", "BIN", "CUPBOARD", "DRAWER"];

const typeIcons: Record<LocationType, typeof Warehouse> = {
  WAREHOUSE: Warehouse,
  ROOM: Home,
  AISLE: FolderOpen,
  RACK: Package,
  SHELF: Package,
  BIN: Package,
  CUPBOARD: FolderOpen,
  DRAWER: Package,
};

const typeColors: Record<LocationType, string> = {
  WAREHOUSE: "bg-primary/10 text-primary",
  ROOM: "bg-info/10 text-info",
  AISLE: "bg-warning/10 text-warning",
  RACK: "bg-success/10 text-success",
  SHELF: "bg-purple-500/10 text-purple-500",
  BIN: "bg-orange-500/10 text-orange-500",
  CUPBOARD: "bg-info/10 text-info",
  DRAWER: "bg-muted text-muted-foreground",
};

interface LocationNodeProps {
  location: Location;
  level: number;
  onEdit: (location: Location) => void;
  onDelete: (location: Location) => void;
  onAddChild: (parentId: string) => void;
}

function LocationNode({ location, level, onEdit, onDelete, onAddChild }: LocationNodeProps) {
  const [expanded, setExpanded] = useState(level < 2);
  const hasChildren = location.children && location.children.length > 0;
  const Icon = typeIcons[location.type];

  return (
    <div>
      <div
        className={cn(
          "group flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-muted/50 transition-colors cursor-pointer",
          level === 0 && "bg-muted/30"
        )}
        style={{ paddingLeft: `${level * 20 + 12}px` }}
      >
        <button
          onClick={() => setExpanded(!expanded)}
          className={cn(
            "flex h-5 w-5 items-center justify-center rounded transition-colors",
            hasChildren ? "hover:bg-muted" : "invisible"
          )}
        >
          {hasChildren &&
            (expanded ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            ))}
        </button>

        <div
          className={cn(
            "flex h-8 w-8 items-center justify-center rounded-lg shrink-0",
            typeColors[location.type]
          )}
        >
          <Icon className="h-4 w-4" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-medium truncate">{location.name}</span>
            {location.code && (
              <code className="text-xs bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                {location.code}
              </code>
            )}
          </div>
        </div>

        <Badge variant="outline" className="shrink-0">
          {location.item_count || 0} items
        </Badge>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="iconSm"
              className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => onAddChild(location.id)}>
              <Plus className="mr-2 h-4 w-4" />
              Add Sub-location
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onEdit(location)}>
              <Edit className="mr-2 h-4 w-4" />
              Edit Location
            </DropdownMenuItem>
            <DropdownMenuItem>
              <Printer className="mr-2 h-4 w-4" />
              Print Label
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive" onClick={() => onDelete(location)}>
              <Trash2 className="mr-2 h-4 w-4" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {hasChildren && expanded && (
        <div className="animate-accordion-down">
          {location.children!.map((child) => (
            <LocationNode 
              key={child.id} 
              location={child} 
              level={level + 1}
              onEdit={onEdit}
              onDelete={onDelete}
              onAddChild={onAddChild}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function Locations() {
  const { currentOrg } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<Location | null>(null);
  const [deletingLocation, setDeletingLocation] = useState<Location | null>(null);
  const [formName, setFormName] = useState("");
  const [formType, setFormType] = useState<LocationType>("ROOM");
  const [formCode, setFormCode] = useState("");
  const [formParentId, setFormParentId] = useState<string | null>(null);
  const [formCapacity, setFormCapacity] = useState("");

  const { data: locations = [], isLoading } = useLocations();
  const { data: flatLocations = [] } = useFlatLocations();
  const createLocation = useCreateLocation();
  const updateLocation = useUpdateLocation();
  const deleteLocation = useDeleteLocation();

  const totalItems = locations.reduce((sum, loc) => {
    const countItems = (l: Location): number => {
      return (l.item_count || 0) + (l.children?.reduce((s, c) => s + countItems(c), 0) || 0);
    };
    return sum + countItems(loc);
  }, 0);

  const resetForm = () => {
    setFormName("");
    setFormType("ROOM");
    setFormCode("");
    setFormParentId(null);
    setFormCapacity("");
  };

  const handleOpenCreate = (parentId?: string) => {
    setEditingLocation(null);
    resetForm();
    if (parentId) {
      setFormParentId(parentId);
    }
    setDialogOpen(true);
  };

  const handleOpenEdit = (location: Location) => {
    setEditingLocation(location);
    setFormName(location.name);
    setFormType(location.type);
    setFormCode(location.code || "");
    setFormParentId(location.parent_id);
    setFormCapacity(location.capacity?.toString() || "");
    setDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setDialogOpen(false);
    setEditingLocation(null);
    resetForm();
  };

  const handleSave = async () => {
    if (!formName.trim()) return;
    
    try {
      if (editingLocation) {
        await updateLocation.mutateAsync({
          id: editingLocation.id,
          name: formName.trim(),
          type: formType,
          code: formCode.trim() || null,
          parent_id: formParentId,
          capacity: formCapacity ? parseInt(formCapacity) : null,
        });
      } else {
        await createLocation.mutateAsync({
          name: formName.trim(),
          type: formType,
          code: formCode.trim() || undefined,
          parent_id: formParentId || undefined,
          capacity: formCapacity ? parseInt(formCapacity) : undefined,
        });
      }
      handleCloseDialog();
    } catch (error) {
      // Error is handled by the mutation
    }
  };

  const handleDelete = async () => {
    if (!deletingLocation) return;
    try {
      await deleteLocation.mutateAsync(deletingLocation.id);
      setDeletingLocation(null);
    } catch (error) {
      // Error is handled by the mutation
    }
  };

  // Show error if no organization is selected
  if (!currentOrg) {
    return (
      <div className="space-y-6 animate-fade-in">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Locations</h1>
          <p className="text-muted-foreground">
            Organize your storage areas and track where items are stored
          </p>
        </div>
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>No Organization Selected</AlertTitle>
          <AlertDescription>
            Please select or create an organization in Settings to manage locations.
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
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Locations</h1>
          <p className="text-muted-foreground">
            Organize your storage areas and track where items are stored
          </p>
        </div>
        <Button className="gap-2" onClick={() => handleOpenCreate()}>
          <Plus className="h-4 w-4" />
          Add Location
        </Button>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search locations..."
            className="pl-9"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="gap-2">
            <Printer className="h-4 w-4" />
            Print All Labels
          </Button>
        </div>
      </div>

      {/* Location Tree */}
      <div className="rounded-xl border border-border bg-card">
        <div className="border-b border-border px-4 py-3">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <MapPin className="h-4 w-4" />
            <span>{locations.length} root locations</span>
            <span className="text-border">•</span>
            <span>{totalItems} total items</span>
          </div>
        </div>
        {locations.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
            <MapPin className="h-12 w-12 mb-4 opacity-50" />
            <p className="text-lg font-medium">No locations yet</p>
            <p className="text-sm mb-4">Create your first location to organize items</p>
            <Button onClick={() => handleOpenCreate()}>
              <Plus className="h-4 w-4 mr-2" />
              Add Location
            </Button>
          </div>
        ) : (
          <div className="p-2">
            {locations.map((location) => (
              <LocationNode 
                key={location.id} 
                location={location} 
                level={0}
                onEdit={handleOpenEdit}
                onDelete={setDeletingLocation}
                onAddChild={handleOpenCreate}
              />
            ))}
          </div>
        )}
      </div>

      {/* Create/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => !open && handleCloseDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingLocation ? "Edit Location" : "Create Location"}</DialogTitle>
            <DialogDescription>
              {editingLocation ? "Update the location details." : "Add a new location to organize your inventory."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label htmlFor="name">Name *</Label>
              <Input
                id="name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Location name"
                className="mt-1.5"
              />
            </div>
            <div>
              <Label htmlFor="type">Type</Label>
              <Select value={formType} onValueChange={(v) => setFormType(v as LocationType)}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {locationTypes.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type.charAt(0) + type.slice(1).toLowerCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="code">Code (Optional)</Label>
              <Input
                id="code"
                value={formCode}
                onChange={(e) => setFormCode(e.target.value)}
                placeholder="e.g., A-R1-S1"
                className="mt-1.5"
              />
            </div>
            <div>
              <Label htmlFor="parent">Parent Location (Optional)</Label>
              <Select value={formParentId || "none"} onValueChange={(v) => setFormParentId(v === "none" ? null : v)}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue placeholder="No parent (root location)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No parent (root location)</SelectItem>
                  {flatLocations
                    .filter(l => l.id !== editingLocation?.id)
                    .map((loc) => (
                      <SelectItem key={loc.id} value={loc.id}>
                        {loc.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="capacity">Capacity (Optional)</Label>
              <Input
                id="capacity"
                type="number"
                value={formCapacity}
                onChange={(e) => setFormCapacity(e.target.value)}
                placeholder="Max items"
                className="mt-1.5"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={handleCloseDialog}>
              Cancel
            </Button>
            <Button 
              onClick={handleSave} 
              disabled={!formName.trim() || createLocation.isPending || updateLocation.isPending}
            >
              {(createLocation.isPending || updateLocation.isPending) ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : editingLocation ? "Save Changes" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deletingLocation} onOpenChange={(open) => !open && setDeletingLocation(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Location</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{deletingLocation?.name}"? 
              {deletingLocation?.children && deletingLocation.children.length > 0 && (
                <span className="text-destructive"> This location has sub-locations that will also be deleted.</span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction 
              onClick={handleDelete} 
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteLocation.isPending}
            >
              {deleteLocation.isPending ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
