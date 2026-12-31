import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useInventoryAccess, useInventoryDashboard, useOutNow } from "@/hooks/useInventory";

type NavItem = [title: string, href: string, permission?: string, count?: number];

/** Menu, scan box and page, laid out as in the agreed design. */
export function AppLayout({ children }: { children: React.ReactNode }) {
  const { organizations, currentOrg, setCurrentOrg, signOut } = useAuth();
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
            {organizations.length > 1 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" className="btn">{currentOrg?.name ?? "No Organization"} ▾</button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  {organizations.map((org) => (
                    <DropdownMenuItem key={org.id} onClick={() => setCurrentOrg(org)}>{org.name}</DropdownMenuItem>
                  ))}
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
