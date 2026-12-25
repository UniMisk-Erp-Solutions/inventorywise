import { useState } from "react";
import { Settings, Users, Building2, Bell, Shield, Copy, RefreshCw, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAuth } from "@/contexts/AuthContext";
import { useOrganizationDetails, useUpdateOrganization, useRegenerateJoinCode, useOrgMembers, useUpdateMemberRole, useRemoveMember } from "@/hooks/useOrganization";
import { useMasterAdmin } from "@/hooks/useMasterAdmin";
import { toast } from "sonner";
import { Database } from "@/integrations/supabase/types";

type AppRole = Database["public"]["Enums"]["app_role"];

const roleLabels: Record<string, string> = {
  org_admin: "Admin",
  inventory_manager: "Manager",
  staff: "Staff",
  viewer: "Viewer",
};

export default function SettingsPage() {
  const { currentOrg } = useAuth();
  const { data: orgDetails, isLoading } = useOrganizationDetails();
  const { data: members = [] } = useOrgMembers();
  const { data: isMasterAdmin } = useMasterAdmin();
  const updateOrg = useUpdateOrganization();
  const regenerateCode = useRegenerateJoinCode();
  const updateRole = useUpdateMemberRole();
  const removeMember = useRemoveMember();

  const [orgName, setOrgName] = useState("");
  const [orgMode, setOrgMode] = useState<"HOUSEHOLD" | "WORKSHOP" | "BOTH">("HOUSEHOLD");

  // Sync form state with loaded data
  useState(() => {
    if (orgDetails) {
      setOrgName(orgDetails.name);
      setOrgMode(orgDetails.mode);
    }
  });

  const handleSaveOrg = async () => {
    if (!currentOrg?.id || !orgName.trim()) return;
    await updateOrg.mutateAsync({
      id: currentOrg.id,
      name: orgName.trim(),
      mode: orgMode,
    });
  };

  const handleCopyJoinCode = () => {
    if (orgDetails?.join_code) {
      navigator.clipboard.writeText(orgDetails.join_code);
      toast.success("Join code copied to clipboard");
    }
  };

  const handleRegenerateCode = async () => {
    if (!currentOrg?.id) return;
    await regenerateCode.mutateAsync(currentOrg.id);
  };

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
      <div>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
            <Settings className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
            <p className="text-muted-foreground">
              Manage your organization and preferences
            </p>
          </div>
        </div>
      </div>

      <Tabs defaultValue="organization" className="space-y-6">
        <TabsList>
          <TabsTrigger value="organization" className="gap-2">
            <Building2 className="h-4 w-4" />
            Organization
          </TabsTrigger>
          <TabsTrigger value="team" className="gap-2">
            <Users className="h-4 w-4" />
            Team
          </TabsTrigger>
          <TabsTrigger value="notifications" className="gap-2">
            <Bell className="h-4 w-4" />
            Notifications
          </TabsTrigger>
          <TabsTrigger value="security" className="gap-2">
            <Shield className="h-4 w-4" />
            Security
          </TabsTrigger>
        </TabsList>

        {/* Organization Tab */}
        <TabsContent value="organization" className="space-y-6">
          <div className="rounded-xl border border-border bg-card p-6">
            <h3 className="font-semibold mb-4">Organization Details</h3>
            <div className="grid gap-4 max-w-md">
              <div>
                <Label htmlFor="org-name">Organization Name</Label>
                <Input
                  id="org-name"
                  value={orgName || orgDetails?.name || ""}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label htmlFor="org-mode">Mode</Label>
                <Select value={orgMode || orgDetails?.mode} onValueChange={(v) => setOrgMode(v as typeof orgMode)}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="HOUSEHOLD">Household</SelectItem>
                    <SelectItem value="WORKSHOP">Workshop / Business</SelectItem>
                    <SelectItem value="BOTH">Both</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Separator className="my-2" />
              <Button className="w-fit" onClick={handleSaveOrg} disabled={updateOrg.isPending}>
                {updateOrg.isPending ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </div>

          {/* Join Code Section */}
          <div className="rounded-xl border border-border bg-card p-6">
            <h3 className="font-semibold mb-4">Organization Join Code</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Share this code with team members so they can join your organization.
            </p>
            <div className="flex items-center gap-3 max-w-md">
              <div className="flex-1">
                <code className="block w-full px-4 py-3 bg-muted rounded-lg text-lg font-mono tracking-widest text-center">
                  {orgDetails?.join_code?.toUpperCase() || "———"}
                </code>
              </div>
              <Button variant="outline" size="icon" onClick={handleCopyJoinCode}>
                <Copy className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="icon" onClick={handleRegenerateCode} disabled={regenerateCode.isPending}>
                <RefreshCw className={`h-4 w-4 ${regenerateCode.isPending ? "animate-spin" : ""}`} />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Regenerating the code will invalidate the old one.
            </p>
          </div>
        </TabsContent>

        {/* Team Tab */}
        <TabsContent value="team" className="space-y-6">
          <div className="rounded-xl border border-border bg-card">
            <div className="border-b border-border px-6 py-4 flex items-center justify-between">
              <h3 className="font-semibold">Team Members ({members.length})</h3>
            </div>
            <div className="divide-y divide-border">
              {members.map((member: any) => (
                <div
                  key={member.id}
                  className="flex items-center gap-4 px-6 py-4 hover:bg-muted/30 transition-colors"
                >
                  <Avatar>
                    <AvatarImage src={member.profile?.avatar_url} />
                    <AvatarFallback className="bg-primary/10 text-primary">
                      {member.profile?.full_name?.split(" ").map((n: string) => n[0]).join("") || "?"}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-medium">{member.profile?.full_name || "Unknown"}</p>
                      {member.status === "pending" && (
                        <Badge variant="softWarning">Pending</Badge>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">{member.profile?.email}</p>
                  </div>
                  <Select 
                    defaultValue={member.role}
                    onValueChange={(v) => updateRole.mutate({ memberId: member.id, role: v as AppRole })}
                  >
                    <SelectTrigger className="w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="org_admin">Admin</SelectItem>
                      <SelectItem value="inventory_manager">Manager</SelectItem>
                      <SelectItem value="staff">Staff</SelectItem>
                      <SelectItem value="viewer">Viewer</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    className="text-destructive"
                    onClick={() => removeMember.mutate(member.id)}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </TabsContent>

        {/* Notifications Tab */}
        <TabsContent value="notifications" className="space-y-6">
          <div className="rounded-xl border border-border bg-card p-6">
            <h3 className="font-semibold mb-4">Email Notifications</h3>
            <div className="space-y-4 max-w-md">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium">Low Stock Alerts</p>
                  <p className="text-sm text-muted-foreground">Get notified when items fall below reorder level</p>
                </div>
                <Switch defaultChecked />
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium">Daily Summary</p>
                  <p className="text-sm text-muted-foreground">Receive a daily digest of inventory changes</p>
                </div>
                <Switch />
              </div>
            </div>
          </div>
        </TabsContent>

        {/* Security Tab */}
        <TabsContent value="security" className="space-y-6">
          <div className="rounded-xl border border-border bg-card p-6">
            <h3 className="font-semibold mb-4">Access Control</h3>
            <div className="space-y-4 max-w-md">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium">Two-Factor Authentication</p>
                  <p className="text-sm text-muted-foreground">Require 2FA for all team members</p>
                </div>
                <Switch />
              </div>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
