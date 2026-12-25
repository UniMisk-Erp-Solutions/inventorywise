import { useState } from "react";
import { ClipboardCheck, Plus, Search, Clock, Check, AlertTriangle, MoreHorizontal, Loader2 } from "lucide-react";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { useAudits, useCreateAudit, useCompleteAudit } from "@/hooks/useAudits";
import { useFlatLocations } from "@/hooks/useLocations";
import { format } from "date-fns";

const statusConfig = {
  pending: { label: "Pending", variant: "softWarning" as const, icon: Clock },
  "in-progress": { label: "In Progress", variant: "softInfo" as const, icon: ClipboardCheck },
  completed: { label: "Completed", variant: "softSuccess" as const, icon: Check },
};

export default function Audits() {
  const [searchQuery, setSearchQuery] = useState("");
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState("");

  const { data: audits = [], isLoading } = useAudits();
  const { data: locations = [] } = useFlatLocations();
  const createAudit = useCreateAudit();
  const completeAudit = useCompleteAudit();

  const handleCreate = async () => {
    await createAudit.mutateAsync({
      location_id: selectedLocation || undefined,
    });
    setCreateDialogOpen(false);
    setSelectedLocation("");
  };

  const handleComplete = async (auditId: string) => {
    await completeAudit.mutateAsync(auditId);
  };

  const filteredAudits = audits.filter((a) =>
    a.location?.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    a.id.toLowerCase().includes(searchQuery.toLowerCase())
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
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-500/10 text-purple-500">
              <ClipboardCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Audits</h1>
              <p className="text-muted-foreground">
                Cycle counts and inventory verification
              </p>
            </div>
          </div>
        </div>
        <Button className="gap-2" onClick={() => setCreateDialogOpen(true)}>
          <Plus className="h-4 w-4" />
          Start New Audit
        </Button>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search audits..."
          className="pl-9"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>

      {/* Audits Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {filteredAudits.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
            <ClipboardCheck className="h-12 w-12 mb-4 opacity-50" />
            <p className="text-lg font-medium">No audits found</p>
            <p className="text-sm">Start a new audit to verify your inventory</p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead>Audit ID</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>Progress</TableHead>
                <TableHead className="text-center">Discrepancies</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="w-12"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredAudits.map((audit) => {
                const statusKey = audit.status === "in-progress" ? "in-progress" : audit.status as keyof typeof statusConfig;
                const status = statusConfig[statusKey] || statusConfig.pending;
                const StatusIcon = status.icon;
                const expectedCount = audit.expected_count || 0;
                const countedCount = audit.counted_count || 0;
                const progress = expectedCount > 0 ? (countedCount / expectedCount) * 100 : 0;
                
                return (
                  <TableRow key={audit.id} className="group">
                    <TableCell>
                      <code className="text-sm font-medium">{audit.id.slice(0, 8)}</code>
                    </TableCell>
                    <TableCell className="font-medium">{audit.location?.name || "All Locations"}</TableCell>
                    <TableCell>
                      <div className="w-32">
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span>{countedCount}/{expectedCount}</span>
                          <span className="text-muted-foreground">{Math.round(progress)}%</span>
                        </div>
                        <Progress value={progress} className="h-1.5" />
                      </div>
                    </TableCell>
                    <TableCell className="text-center">
                      {(audit.discrepancy_count || 0) > 0 ? (
                        <Badge variant="softDestructive" className="gap-1">
                          <AlertTriangle className="h-3 w-3" />
                          {audit.discrepancy_count}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={status.variant} className="gap-1">
                        <StatusIcon className="h-3 w-3" />
                        {status.label}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div>
                        <p className="text-sm">{format(new Date(audit.created_at), "MMM d, yyyy")}</p>
                        <p className="text-xs text-muted-foreground">{format(new Date(audit.created_at), "h:mm a")}</p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="iconSm"
                            className="opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem>View Details</DropdownMenuItem>
                          {audit.status !== "completed" && (
                            <DropdownMenuItem onClick={() => handleComplete(audit.id)}>
                              Mark Complete
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>

      {/* Create Dialog */}
      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Start New Audit</DialogTitle>
            <DialogDescription>Create a new inventory audit for a specific location or all locations.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label htmlFor="location">Location (Optional)</Label>
              <Select value={selectedLocation} onValueChange={setSelectedLocation}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue placeholder="All locations" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All Locations</SelectItem>
                  {locations.map((loc) => (
                    <SelectItem key={loc.id} value={loc.id}>{loc.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground mt-1">
                Leave empty to audit all locations
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={createAudit.isPending}>
              {createAudit.isPending ? "Creating..." : "Start Audit"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
