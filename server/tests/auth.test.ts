import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { supabaseAuthenticator } from "../src/auth.ts";

const org = randomUUID();
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

function login(user: [number, unknown], members: [number, unknown] = [200, []]) {
  const fetchFn = vi.fn(async (url: string | URL | globalThis.Request) =>
    String(url).includes("/auth/v1/user") ? reply(...user) : reply(...members));
  return { fetchFn, authenticate: supabaseAuthenticator("https://login.test/", "key", { fetchFn: fetchFn as typeof fetch }) };
}

describe("existing login", () => {
  it("takes the role from the active organisation membership", async () => {
    const { authenticate, fetchFn } = login([200, { id: "u1", email: "a@b.c" }], [200, [{ role: "staff" }]]);
    expect(await authenticate("token", org)).toEqual({ userId: "u1", userName: "a@b.c", orgId: org, role: "staff" });
    const url = String(fetchFn.mock.calls[1][0]);
    expect(url).toContain(`org_id=eq.${org}`);
    expect(url).toContain("user_id=eq.u1");
    expect(url).toContain("status=eq.active");
    await authenticate("token", org);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    await authenticate("another token", org);
    expect(fetchFn).toHaveBeenCalledTimes(4);
  });

  it("refuses bad tokens, non-members and an unreachable login", async () => {
    await expect(login([401, {}]).authenticate("t", org)).rejects.toMatchObject({ status: 401 });
    expect(await login([200, { id: "u1" }]).authenticate("t", org)).toBeNull();
    await expect(login([500, {}]).authenticate("t", org)).rejects.toMatchObject({ status: 503 });
  });
});
