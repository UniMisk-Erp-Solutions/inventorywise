import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Package,
  MapPin,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowLeftRight,
  ClipboardCheck,
  BarChart3,
  Tags,
  Printer,
  Settings,
  ChevronDown,
  Building2,
  Users,
  CreditCard,
  ChevronLeft,
  ChevronRight,
  Search,
  Bell,
  LogOut,
  Plus,
  Box,
  Shield,
  Warehouse,
  Boxes,
  PackagePlus,
  ScanBarcode,
  ClipboardList,
  History,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { useAuth } from "@/contexts/AuthContext";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useMasterAdmin } from "@/hooks/useMasterAdmin";

interface NavItem {
  title: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}

const mainNavItems: NavItem[] = [
  { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { title: "Products", href: "/products", icon: Package },
  { title: "Categories", href: "/categories", icon: Tags },
  { title: "Locations", href: "/locations", icon: MapPin },
];

const inventoryNavItems: NavItem[] = [
  { title: "Check In", href: "/check-in", icon: ArrowDownToLine },
  { title: "Check Out", href: "/check-out", icon: ArrowUpFromLine },
  { title: "Transfers", href: "/transfers", icon: ArrowLeftRight },
  { title: "Audits", href: "/audits", icon: ClipboardCheck },
];

const stockRegisterNavItems: NavItem[] = [
  { title: "Overview", href: "/inventory", icon: Warehouse },
  { title: "Scan Barcode", href: "/inventory/scan", icon: ScanBarcode },
  { title: "Items", href: "/inventory/items", icon: Boxes },
  { title: "Print Labels", href: "/inventory/labels", icon: Printer },
  { title: "Stock In", href: "/inventory/stock-in", icon: PackagePlus },
  { title: "Requests", href: "/inventory/requests", icon: ClipboardList },
  { title: "History & Reports", href: "/inventory/history", icon: History },
];

const toolsNavItems: NavItem[] = [
  { title: "Reports", href: "/reports", icon: BarChart3 },
  { title: "Label Center", href: "/labels", icon: Printer },
  { title: "Settings", href: "/settings", icon: Settings },
];

const adminNavItem: NavItem = {
  title: "Admin Panel",
  href: "/admin",
  icon: Shield,
};

function CreateOrgDialog({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [mode, setMode] = useState<"HOUSEHOLD" | "WORKSHOP" | "BOTH">("HOUSEHOLD");
  const [loading, setLoading] = useState(false);
  const { user } = useAuth();

  const handleCreate = async () => {
    if (!name.trim() || !user) return;
    
    setLoading(true);
    try {
      // Create organization
      const { data: org, error: orgError } = await supabase
        .from("organizations")
        .insert({ name: name.trim(), mode })
        .select()
        .single();

      if (orgError) throw orgError;

      // Add current user as org_admin
      const { error: memberError } = await supabase
        .from("org_members")
        .insert({
          org_id: org.id,
          user_id: user.id,
          role: "org_admin",
          status: "active",
        });

      if (memberError) throw memberError;

      toast.success("Organization created successfully!");
      setOpen(false);
      setName("");
      onCreated();
    } catch (error: any) {
      toast.error(error.message || "Failed to create organization");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
          <Plus className="mr-2 h-4 w-4" />
          Create Organization
        </DropdownMenuItem>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Organization</DialogTitle>
          <DialogDescription>
            Create a new organization to manage your inventory.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div>
            <Label htmlFor="org-name">Organization Name</Label>
            <Input
              id="org-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My Inventory"
              className="mt-1.5"
            />
          </div>
          <div>
            <Label htmlFor="org-mode">Mode</Label>
            <Select value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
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
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={loading || !name.trim()}>
            {loading ? "Creating..." : "Create"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function TopBar() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  
  const handleSignOut = async () => {
    await signOut();
    navigate("/auth");
  };

  const userInitials = user?.user_metadata?.full_name
    ? user.user_metadata.full_name.split(" ").map((n: string) => n[0]).join("")
    : user?.email?.slice(0, 2).toUpperCase() || "U";

  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-4 border-b border-border bg-background/95 backdrop-blur-sm px-6">
      <div className="flex-1 max-w-md">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search products, locations..."
            className="pl-9 bg-muted/50 border-0 focus-visible:ring-1"
          />
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" className="relative">
          <Bell className="h-4 w-4" />
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="gap-2 pl-2 pr-3">
              <Avatar className="h-7 w-7">
                <AvatarImage src={user?.user_metadata?.avatar_url} />
                <AvatarFallback className="bg-primary/10 text-primary text-xs">
                  {userInitials}
                </AvatarFallback>
              </Avatar>
              <span className="text-sm font-medium hidden sm:inline">
                {user?.user_metadata?.full_name || user?.email?.split("@")[0]}
              </span>
              <ChevronDown className="h-3 w-3 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>
              <div>
                <p className="font-medium">{user?.user_metadata?.full_name || "User"}</p>
                <p className="text-xs text-muted-foreground">{user?.email}</p>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate("/settings")}>
              <Settings className="mr-2 h-4 w-4" />
              Settings
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleSignOut} className="text-destructive">
              <LogOut className="mr-2 h-4 w-4" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

export function AppLayout({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="flex h-screen w-full bg-background">
      <aside
        className={cn(
          "flex flex-col border-r border-sidebar-border bg-sidebar transition-all duration-300 shrink-0",
          collapsed ? "w-16" : "w-64"
        )}
      >
        <SidebarContent collapsed={collapsed} setCollapsed={setCollapsed} />
      </aside>

      <div className="flex flex-1 flex-col min-w-0">
        <TopBar />
        <main className="flex-1 overflow-auto p-6">{children}</main>
      </div>
    </div>
  );
}

function AdminNavSection({
  collapsed,
  isActive,
}: {
  collapsed: boolean;
  isActive: (href: string) => boolean;
}) {
  const { data: isMasterAdmin } = useMasterAdmin();

  if (!isMasterAdmin) return null;

  return (
    <div className="space-y-1">
      <Link
        to={adminNavItem.href}
        className={cn(
          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-all duration-200",
          "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
          isActive(adminNavItem.href)
            ? "bg-primary text-primary-foreground font-medium"
            : "text-sidebar-foreground/70"
        )}
      >
        <adminNavItem.icon className="h-4 w-4 shrink-0" />
        {!collapsed && <span className="flex-1">{adminNavItem.title}</span>}
      </Link>
    </div>
  );
}

function SidebarContent({
  collapsed,
  setCollapsed,
}: {
  collapsed: boolean;
  setCollapsed: (v: boolean) => void;
}) {
  const location = useLocation();
  const { organizations, currentOrg, setCurrentOrg, refreshOrganizations } = useAuth();
  const { data: isMasterAdmin } = useMasterAdmin();
  const [inventoryOpen, setInventoryOpen] = useState(true);
  const [toolsOpen, setToolsOpen] = useState(true);

  const isActive = (href: string) => location.pathname === href;

  const NavLink = ({ item }: { item: NavItem }) => (
    <Link
      to={item.href}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-all duration-200",
        "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        isActive(item.href)
          ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
          : "text-sidebar-foreground/70"
      )}
    >
      <item.icon className="h-4 w-4 shrink-0" />
      {!collapsed && (
        <>
          <span className="flex-1">{item.title}</span>
          {item.badge && (
            <Badge variant="soft" className="text-[10px] px-1.5 py-0">
              {item.badge}
            </Badge>
          )}
        </>
      )}
    </Link>
  );

  return (
    <>
      <div className="flex items-center gap-3 border-b border-sidebar-border px-4 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shrink-0">
          <Box className="h-5 w-5" />
        </div>
        {!collapsed && (
          <div className="flex-1 min-w-0">
            {/* Only show org switcher for users with multiple orgs or master admins */}
            {(organizations.length > 1 || isMasterAdmin) ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="flex w-full items-center gap-2 rounded-md hover:bg-sidebar-accent px-2 py-1 transition-colors">
                    <div className="flex-1 text-left min-w-0">
                      <p className="text-sm font-semibold truncate">
                        {currentOrg?.name || "Select Organization"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {currentOrg?.mode || "No org selected"}
                      </p>
                    </div>
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56">
                  <DropdownMenuLabel>Organizations</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {organizations.map((org) => (
                    <DropdownMenuItem
                      key={org.id}
                      onClick={() => setCurrentOrg(org)}
                      className={cn(
                        "cursor-pointer",
                        currentOrg?.id === org.id && "bg-accent"
                      )}
                    >
                      <Building2 className="mr-2 h-4 w-4" />
                      <div className="flex-1">
                        <p className="text-sm font-medium">{org.name}</p>
                        <p className="text-xs text-muted-foreground">{org.mode}</p>
                      </div>
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <CreateOrgDialog onCreated={refreshOrganizations} />
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <div className="px-2 py-1">
                <p className="text-sm font-semibold truncate">
                  {currentOrg?.name || "No Organization"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {currentOrg?.mode || ""}
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-6 scrollbar-thin">
        <AdminNavSection collapsed={collapsed} isActive={isActive} />
        <div className="space-y-1">
          {mainNavItems.map((item) => (
            <NavLink key={item.href} item={item} />
          ))}
        </div>

        <div className="space-y-1">
          {!collapsed && (
            <p className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Stock Register
            </p>
          )}
          {stockRegisterNavItems.map((item) => (
            <NavLink key={item.href} item={item} />
          ))}
        </div>

        <Collapsible open={inventoryOpen} onOpenChange={setInventoryOpen}>
          {!collapsed && (
            <CollapsibleTrigger asChild>
              <button className="flex w-full items-center gap-2 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors">
                <span>Inventory</span>
                <ChevronDown
                  className={cn(
                    "h-3 w-3 transition-transform",
                    inventoryOpen && "rotate-180"
                  )}
                />
              </button>
            </CollapsibleTrigger>
          )}
          <CollapsibleContent className="space-y-1 pt-1">
            {inventoryNavItems.map((item) => (
              <NavLink key={item.href} item={item} />
            ))}
          </CollapsibleContent>
        </Collapsible>

        <Collapsible open={toolsOpen} onOpenChange={setToolsOpen}>
          {!collapsed && (
            <CollapsibleTrigger asChild>
              <button className="flex w-full items-center gap-2 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors">
                <span>Tools</span>
                <ChevronDown
                  className={cn(
                    "h-3 w-3 transition-transform",
                    toolsOpen && "rotate-180"
                  )}
                />
              </button>
            </CollapsibleTrigger>
          )}
          <CollapsibleContent className="space-y-1 pt-1">
            {toolsNavItems.map((item) => (
              <NavLink key={item.href} item={item} />
            ))}
          </CollapsibleContent>
        </Collapsible>
      </nav>

      <div className="border-t border-sidebar-border p-3">
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-center"
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </Button>
      </div>
    </>
  );
}
