import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import {
  Building2,
  Users,
  Package,
  MapPin,
  Loader2,
  MoreHorizontal,
  Shield,
  Eye,
  Plus,
  Trash2,
  UserPlus,
  Edit,
} from "lucide-react";
import { useMasterAdmin, useAllOrganizations, useAllUsers, usePlatformStats } from "@/hooks/useMasterAdmin";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { format } from "date-fns";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

function StatCard({
  title,
  value,
  icon: Icon,
}: {
  title: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-4 p-6">
        <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10">
          <Icon className="h-6 w-6 text-primary" />
        </div>
        <div>
          <p className="text-sm text-muted-foreground">{title}</p>
          <p className="text-2xl font-bold">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function CreateOrganizationDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [name, setName] = useState("");
  const [mode, setMode] = useState<"HOUSEHOLD" | "WORKSHOP" | "BOTH">("HOUSEHOLD");
  const [loading, setLoading] = useState(false);
  const queryClient = useQueryClient();

  const handleCreate = async () => {
    if (!name.trim()) {
      toast.error("Organization name is required");
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase
        .from("organizations")
        .insert({ name: name.trim(), mode });

      if (error) throw error;

      toast.success("Organization created successfully");
      queryClient.invalidateQueries({ queryKey: ["allOrganizations"] });
      queryClient.invalidateQueries({ queryKey: ["platformStats"] });
      onOpenChange(false);
      setName("");
      setMode("HOUSEHOLD");
    } catch (error: any) {
      toast.error(error.message || "Failed to create organization");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Organization</DialogTitle>
          <DialogDescription>
            Create a new organization for the platform.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="org-name">Organization Name</Label>
            <Input
              id="org-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter organization name"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="org-mode">Mode</Label>
            <Select value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="HOUSEHOLD">Household</SelectItem>
                <SelectItem value="WORKSHOP">Workshop / Business</SelectItem>
                <SelectItem value="BOTH">Both</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={loading || !name.trim()}>
            {loading ? "Creating..." : "Create Organization"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AddUserToOrgDialog({
  open,
  onOpenChange,
  organizations,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizations: any[];
}) {
  const [selectedOrg, setSelectedOrg] = useState("");
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState<string>("staff");
  const [loading, setLoading] = useState(false);
  const queryClient = useQueryClient();

  const handleAdd = async () => {
    if (!selectedOrg || !userId.trim()) {
      toast.error("Please select an organization and enter a user ID");
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase
        .from("org_members")
        .insert({
          org_id: selectedOrg,
          user_id: userId.trim(),
          role: role as any,
          status: "active",
        });

      if (error) throw error;

      toast.success("User added to organization");
      queryClient.invalidateQueries({ queryKey: ["allOrganizations"] });
      queryClient.invalidateQueries({ queryKey: ["allUsers"] });
      onOpenChange(false);
      setSelectedOrg("");
      setUserId("");
      setRole("staff");
    } catch (error: any) {
      toast.error(error.message || "Failed to add user to organization");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add User to Organization</DialogTitle>
          <DialogDescription>
            Add an existing user to an organization with a specific role.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label>Organization</Label>
            <Select value={selectedOrg} onValueChange={setSelectedOrg}>
              <SelectTrigger>
                <SelectValue placeholder="Select organization" />
              </SelectTrigger>
              <SelectContent>
                {organizations.map((org) => (
                  <SelectItem key={org.id} value={org.id}>
                    {org.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="user-id">User ID</Label>
            <Input
              id="user-id"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              placeholder="Enter user ID (UUID)"
            />
          </div>
          <div className="space-y-2">
            <Label>Role</Label>
            <Select value={role} onValueChange={setRole}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="org_admin">Org Admin</SelectItem>
                <SelectItem value="inventory_manager">Inventory Manager</SelectItem>
                <SelectItem value="staff">Staff</SelectItem>
                <SelectItem value="viewer">Viewer</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleAdd} disabled={loading || !selectedOrg || !userId.trim()}>
            {loading ? "Adding..." : "Add User"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditOrganizationDialog({
  open,
  onOpenChange,
  organization,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organization: any | null;
}) {
  const [name, setName] = useState(organization?.name || "");
  const [mode, setMode] = useState<"HOUSEHOLD" | "WORKSHOP" | "BOTH">(organization?.mode || "HOUSEHOLD");
  const [loading, setLoading] = useState(false);
  const queryClient = useQueryClient();

  const handleUpdate = async () => {
    if (!name.trim() || !organization) {
      toast.error("Organization name is required");
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase
        .from("organizations")
        .update({ name: name.trim(), mode })
        .eq("id", organization.id);

      if (error) throw error;

      toast.success("Organization updated successfully");
      queryClient.invalidateQueries({ queryKey: ["allOrganizations"] });
      onOpenChange(false);
    } catch (error: any) {
      toast.error(error.message || "Failed to update organization");
    } finally {
      setLoading(false);
    }
  };

  // Update local state when organization changes
  useState(() => {
    if (organization) {
      setName(organization.name);
      setMode(organization.mode);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Organization</DialogTitle>
          <DialogDescription>
            Update organization details.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="edit-org-name">Organization Name</Label>
            <Input
              id="edit-org-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter organization name"
            />
          </div>
          <div className="space-y-2">
            <Label>Mode</Label>
            <Select value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="HOUSEHOLD">Household</SelectItem>
                <SelectItem value="WORKSHOP">Workshop / Business</SelectItem>
                <SelectItem value="BOTH">Both</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleUpdate} disabled={loading || !name.trim()}>
            {loading ? "Updating..." : "Update Organization"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function OrganizationsSection() {
  const { data: organizations = [], isLoading, refetch } = useAllOrganizations();
  const { setCurrentOrg } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [selectedOrg, setSelectedOrg] = useState<any>(null);

  const handleDelete = async (orgId: string) => {
    if (!confirm("Are you sure you want to delete this organization? This action cannot be undone.")) {
      return;
    }

    try {
      // First delete all org_members
      await supabase.from("org_members").delete().eq("org_id", orgId);
      
      // Then delete the organization
      const { error } = await supabase.from("organizations").delete().eq("id", orgId);
      
      if (error) throw error;

      toast.success("Organization deleted successfully");
      queryClient.invalidateQueries({ queryKey: ["allOrganizations"] });
      queryClient.invalidateQueries({ queryKey: ["platformStats"] });
    } catch (error: any) {
      toast.error(error.message || "Failed to delete organization");
    }
  };

  const handleViewAsOrg = (org: any) => {
    setCurrentOrg({
      id: org.id,
      name: org.name,
      mode: org.mode,
      logo_url: org.logo_url,
    });
    navigate("/dashboard");
    toast.success(`Switched to ${org.name}`);
  };

  const handleEdit = (org: any) => {
    setSelectedOrg(org);
    setEditDialogOpen(true);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-32">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5" />
            All Organizations ({organizations.length})
          </CardTitle>
          <Button onClick={() => setCreateDialogOpen(true)} size="sm">
            <Plus className="h-4 w-4 mr-2" />
            Create Organization
          </Button>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Mode</TableHead>
                <TableHead>Members</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="w-[70px]"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {organizations.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground">
                    No organizations found
                  </TableCell>
                </TableRow>
              ) : (
                organizations.map((org) => (
                  <TableRow key={org.id}>
                    <TableCell className="font-medium">{org.name}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{org.mode}</Badge>
                    </TableCell>
                    <TableCell>
                      {Array.isArray(org.org_members) ? org.org_members.length : 0}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {format(new Date(org.created_at), "MMM d, yyyy")}
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => handleViewAsOrg(org)}>
                            <Eye className="mr-2 h-4 w-4" />
                            View as this org
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleEdit(org)}>
                            <Edit className="mr-2 h-4 w-4" />
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => handleDelete(org.id)}
                            className="text-destructive"
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <CreateOrganizationDialog open={createDialogOpen} onOpenChange={setCreateDialogOpen} />
      <EditOrganizationDialog
        open={editDialogOpen}
        onOpenChange={setEditDialogOpen}
        organization={selectedOrg}
      />
    </>
  );
}

function UsersSection() {
  const { data: users = [], isLoading } = useAllUsers();
  const { data: organizations = [] } = useAllOrganizations();
  const queryClient = useQueryClient();
  const [addUserDialogOpen, setAddUserDialogOpen] = useState(false);

  const handleRemoveFromOrg = async (userId: string, orgId: string) => {
    if (!confirm("Are you sure you want to remove this user from the organization?")) {
      return;
    }

    try {
      const { error } = await supabase
        .from("org_members")
        .delete()
        .eq("user_id", userId)
        .eq("org_id", orgId);

      if (error) throw error;

      toast.success("User removed from organization");
      queryClient.invalidateQueries({ queryKey: ["allUsers"] });
      queryClient.invalidateQueries({ queryKey: ["allOrganizations"] });
    } catch (error: any) {
      toast.error(error.message || "Failed to remove user");
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-32">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            All Users ({users.length})
          </CardTitle>
          <Button onClick={() => setAddUserDialogOpen(true)} size="sm">
            <UserPlus className="h-4 w-4 mr-2" />
            Add User to Org
          </Button>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Organizations</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead className="w-[70px]"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground">
                    No users found
                  </TableCell>
                </TableRow>
              ) : (
                users.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar className="h-8 w-8">
                          <AvatarImage src={user.avatar_url || undefined} />
                          <AvatarFallback className="bg-primary/10 text-primary text-xs">
                            {user.full_name
                              ? user.full_name.split(" ").map((n: string) => n[0]).join("")
                              : user.email?.slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div>
                          <p className="font-medium">{user.full_name || "Unknown"}</p>
                          <p className="text-xs text-muted-foreground">{user.id.slice(0, 8)}...</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{user.email}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {!user.org_members || !Array.isArray(user.org_members) || user.org_members.length === 0 ? (
                          <span className="text-muted-foreground text-sm">None</span>
                        ) : (
                          (user.org_members as any[]).slice(0, 3).map((membership: any) => (
                            <Badge key={membership.id} variant="secondary" className="text-xs">
                              {membership.organizations?.name}
                            </Badge>
                          ))
                        )}
                        {Array.isArray(user.org_members) && user.org_members.length > 3 && (
                          <Badge variant="outline" className="text-xs">
                            +{user.org_members.length - 3} more
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {format(new Date(user.created_at), "MMM d, yyyy")}
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {Array.isArray(user.org_members) && user.org_members.length > 0 ? (
                            <>
                              <div className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
                                Remove from org:
                              </div>
                              {(user.org_members as any[]).map((membership: any) => (
                                <DropdownMenuItem
                                  key={membership.id}
                                  onClick={() => handleRemoveFromOrg(user.id, membership.org_id)}
                                  className="text-destructive"
                                >
                                  <Trash2 className="mr-2 h-4 w-4" />
                                  {membership.organizations?.name}
                                </DropdownMenuItem>
                              ))}
                            </>
                          ) : (
                            <div className="px-2 py-1.5 text-sm text-muted-foreground">
                              No organization memberships
                            </div>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <AddUserToOrgDialog
        open={addUserDialogOpen}
        onOpenChange={setAddUserDialogOpen}
        organizations={organizations}
      />
    </>
  );
}

export default function AdminDashboard() {
  const { data: isMasterAdmin, isLoading: checkingAdmin } = useMasterAdmin();
  const { data: stats, isLoading: loadingStats } = usePlatformStats();
  const [activeTab, setActiveTab] = useState("overview");

  if (checkingAdmin) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isMasterAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Shield className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Admin Dashboard</h1>
          <p className="text-muted-foreground">
            Platform-wide management and analytics
          </p>
        </div>
      </div>

      {loadingStats ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Card key={i}>
              <CardContent className="flex items-center gap-4 p-6">
                <div className="h-12 w-12 rounded-lg bg-muted animate-pulse" />
                <div className="space-y-2">
                  <div className="h-3 w-20 bg-muted rounded animate-pulse" />
                  <div className="h-6 w-12 bg-muted rounded animate-pulse" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="Total Organizations"
            value={stats?.totalOrganizations || 0}
            icon={Building2}
          />
          <StatCard
            title="Total Users"
            value={stats?.totalUsers || 0}
            icon={Users}
          />
          <StatCard
            title="Total Products"
            value={stats?.totalProducts || 0}
            icon={Package}
          />
          <StatCard
            title="Total Locations"
            value={stats?.totalLocations || 0}
            icon={MapPin}
          />
        </div>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="organizations">Organizations</TabsTrigger>
          <TabsTrigger value="users">Users</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6 mt-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <OrganizationsSection />
            <UsersSection />
          </div>
        </TabsContent>

        <TabsContent value="organizations" className="mt-6">
          <OrganizationsSection />
        </TabsContent>

        <TabsContent value="users" className="mt-6">
          <UsersSection />
        </TabsContent>
      </Tabs>
    </div>
  );
}
