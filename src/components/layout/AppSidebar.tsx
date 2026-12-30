import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Plus } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useMasterAdmin } from "@/hooks/useMasterAdmin";
import { useInventoryAccess, useInventoryDashboard, useOutNow } from "@/hooks/useInventory";

type NavItem = [title: string, href: string, permission?: string, count?: number];

/** Menu, scan box and page, laid out as in the agreed design. */
export function AppLayout({ children }: { children: React.ReactNode }) {
  const { organizations, currentOrg, setCurrentOrg, refreshOrganizations, signOut } = useAuth();
  const { data: isMasterAdmin } = useMasterAdmin();
  const { can, role } = useInventoryAccess();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const waiting = useInventoryDashboard().data?.pending_requests;
  const out = useOutNow().length;

  const groups: [string, NavItem[]][] = [
    ["", [
      ["Home", "/inventory"], ["Items", "/inventory/items"], ["Who has what", "/inventory/holding", undefined, out],
      ["Requests", "/inventory/requests", undefined, waiting], ["History and reports", "/inventory/history", "movements.view"],
      ["Print labels", "/inventory/labels"],
    ]],
    ["Manage", [
      ["Categories", "/inventory/categories"], ["Locations", "/inventory/locations"],
      ["Stock count", "/inventory/count", "stock.adjust"], ["Settings", "/settings"],
      ...(isMasterAdmin ? [["Admin panel", "/admin"] as NavItem] : []),
    ]],
  ];
  const on = (href: string) => pathname === href || (href === "/inventory/items" && /^\/inventory\/(items\/|bulk)/.test(pathname));

  return (
    <div className="sr app">
      <aside>
        <div className="logo"><i>{currentOrg?.name?.[0]?.toUpperCase() ?? "S"}</i><span>{currentOrg?.name ?? "StockNest"}</span></div>
        <nav aria-label="Main">
          {groups.map(([group, links]) => (
            <div key={group}>
              {group && <h4>{group}</h4>}
              {links.filter(([, , permission]) => !permission || can(permission)).map(([title, href, , count]) => (
                <Link key={href} to={href} className={on(href) ? "on" : ""} aria-current={on(href) ? "page" : undefined}>
                  {title}{!!count && <span className="count">{count}</span>}
                </Link>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      <div>
        <header>
          <form role="search" onSubmit={(e) => {
            e.preventDefault();
            const text = String(new FormData(e.currentTarget).get("search") ?? "").trim();
            if (text) navigate(`/inventory/items?search=${encodeURIComponent(text)}`);
            e.currentTarget.reset();
          }}>
            <input name="search" autoComplete="off" aria-label="Scan a barcode or search" placeholder="Scan a barcode, or type a name and press Enter" />
            <button className="btn main">Find</button>
          </form>
          <Link className="btn" to="/inventory/scan">Camera scan</Link>
          <div className="role flex flex-wrap items-center gap-2">
            {(organizations.length !== 1 || isMasterAdmin) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" className="btn">{currentOrg?.name ?? "No Organization"} ▾</button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  {organizations.map((org) => (
                    <DropdownMenuItem key={org.id} onClick={() => setCurrentOrg(org)}>{org.name}</DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <CreateOrgDialog onCreated={refreshOrganizations} />
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {role && <span className="chip grey">{ROLE_NAMES[role] ?? role}</span>}
            <button type="button" className="btn" onClick={async () => { await signOut(); navigate("/auth"); }}>Sign out</button>
          </div>
        </header>
        <main>{children}</main>
      </div>
    </div>
  );
}

const ROLE_NAMES: Record<string, string> = { org_admin: "Admin", inventory_manager: "Manager", staff: "Staff", viewer: "Viewer" };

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
      // One database function makes the organisation and its admin together: the access
      // rules do not let a new user read or join an organisation in separate steps.
      const { error } = await supabase.rpc("create_organization_with_admin", {
        _name: name.trim(),
        _mode: mode,
        _user_id: user.id,
      });

      if (error) throw error;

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
