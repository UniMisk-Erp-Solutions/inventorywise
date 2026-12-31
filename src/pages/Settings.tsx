import { FormEvent, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card, Empty } from "@/components/inventory/design";
import { ConfirmDialog } from "@/components/inventory/shared";
import { useAuth } from "@/contexts/AuthContext";
import { useInventoryAccess, useInventoryWrite } from "@/hooks/useInventory";
import { inventoryApi } from "@/lib/inventoryApi";
import { authRequest } from "@/lib/session";

interface Member { user_id: string; email: string; full_name: string; role: string; has_password: boolean }

const ROLES = [["org_admin", "Admin"], ["inventory_manager", "Manager"], ["staff", "Staff"], ["viewer", "Viewer"]];
const RoleOptions = () => <>{ROLES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</>;

export default function SettingsPage() {
  const { can } = useInventoryAccess();
  return (
    <div className="max-w-3xl">
      <h1>Settings</h1>
      <p className="sub">Your password{can("team.manage") ? ", your team and the company name" : ""}.</p>
      {can("team.manage") && <><Organisation /><Team /></>}
      <Password />
    </div>
  );
}

function Organisation() {
  const { currentOrg, refreshOrganizations } = useAuth();
  const [name, setName] = useState<string | null>(null);
  const save = useInventoryWrite("Name saved");
  const value = name ?? currentOrg?.name ?? "";
  return (
    <Card title="Company name">
      <form className="row" onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) save.mutate({ method: "PATCH", path: "/organisation", body: { name: value } }, { onSuccess: () => { refreshOrganizations(); } });
      }}>
        <div className="sgrow"><input aria-label="Company name" value={value} onChange={(e) => setName(e.target.value)} /></div>
        <button className="btn main" disabled={!value.trim() || save.isPending}>Save</button>
      </form>
    </Card>
  );
}

function Team() {
  const { currentOrg, user, refreshOrganizations } = useAuth();
  const queryClient = useQueryClient();
  const team = useQuery({
    queryKey: ["team", currentOrg?.id],
    queryFn: () => inventoryApi.get<Member[]>(currentOrg!.id, "/team"),
    enabled: !!currentOrg,
  });
  const [form, setForm] = useState({ email: "", full_name: "", role: "staff" });
  const [link, setLink] = useState<{ name: string; url: string } | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const write = useInventoryWrite<{ link_token?: string | null }>("Saved");
  const done = (name: string) => (saved: { link_token?: string | null }) => {
    if (saved.link_token) setLink({ name, url: `${window.location.origin}/set-password#${saved.link_token}` });
    queryClient.invalidateQueries({ queryKey: ["team"] });
    refreshOrganizations();
  };

  const add = (e: FormEvent) => {
    e.preventDefault();
    write.mutate({ path: "/team", body: form }, {
      onSuccess: (saved) => { done(form.full_name)(saved); setForm({ email: "", full_name: "", role: "staff" }); },
    });
  };

  return (
    <Card title="Team">
      {link && (
        <div className="pad space-y-2">
          <b>Send this link to {link.name}. It works once, for 7 days.</b>
          <input readOnly aria-label="Password link" value={link.url} onFocus={(e) => e.target.select()} />
          <button type="button" className="btn" onClick={() => { navigator.clipboard?.writeText(link.url); toast.success("Link copied"); }}>Copy link</button>
        </div>
      )}
      {team.isError && <Empty>{(team.error as Error).message}</Empty>}
      {team.data?.map((m) => (
        <div key={m.user_id} className="row">
          <div className="sgrow"><b>{m.full_name}</b><div className="muted">{m.email}{!m.has_password && " · has not set a password yet"}</div></div>
          <select style={{ width: 130 }} aria-label={`Role of ${m.full_name}`} value={m.role}
            onChange={(e) => write.mutate({ method: "PATCH", path: `/team/${m.user_id}`, body: { role: e.target.value } }, { onSuccess: done(m.full_name) })}>
            <RoleOptions />
          </select>
          <button type="button" className="btn" onClick={() => write.mutate({ path: `/team/${m.user_id}/link` }, { onSuccess: done(m.full_name) })}>New password link</button>
          {m.user_id !== user?.id && <button type="button" className="btn danger" onClick={() => setRemoving(m)}>Remove</button>}
        </div>
      ))}
      <form className="row" onSubmit={add}>
        <div className="sgrow"><input aria-label="Name" placeholder="Name" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
        <div className="sgrow"><input aria-label="Email" placeholder="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
        <select style={{ width: 130 }} aria-label="Role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><RoleOptions /></select>
        <button className="btn main" disabled={write.isPending}>Add person</button>
      </form>
      <ConfirmDialog open={!!removing} title={`Remove ${removing?.full_name}?`} action="Yes, remove" pending={write.isPending}
        description="They can no longer open your inventory. Their past records stay."
        onCancel={() => setRemoving(null)}
        onConfirm={() => removing && write.mutate({ path: `/team/${removing.user_id}/remove` },
          { onSuccess: done(removing.full_name), onSettled: () => setRemoving(null) })} />
    </Card>
  );
}

function Password() {
  const { user } = useAuth();
  const [form, setForm] = useState({ current: "", password: "" });
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await authRequest("/password", form);
      setForm({ current: "", password: "" });
      toast.success("Password changed");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={`Change password · ${user?.email ?? ""}`}>
      <form className="row" onSubmit={submit}>
        <div className="sgrow"><input type="password" aria-label="Current password" placeholder="Current password" autoComplete="current-password" required value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} /></div>
        <div className="sgrow"><input type="password" aria-label="New password" placeholder="New password (8 or more)" autoComplete="new-password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
        <button className="btn main" disabled={busy}>Change</button>
      </form>
    </Card>
  );
}
