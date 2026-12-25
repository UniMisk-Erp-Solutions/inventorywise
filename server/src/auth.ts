import { createHash } from "node:crypto";
import { AppError } from "./errors.ts";

export interface Identity {
  userId: string;
  userName: string;
  orgId: string;
  role: string;
}

/** Resolves a login token and organisation to a verified member, or null for a non-member. */
export type Authenticate = (token: string, orgId: string) => Promise<Identity | null>;

interface LoginUser {
  id: string;
  email?: string;
  user_metadata?: { full_name?: string };
}

const unauthenticated = () => new AppError(401, "unauthenticated", "Please sign in again");

/**
 * Uses the application's existing login: Supabase verifies the token, and the
 * member's role is read from org_members with the user's own token, so the
 * existing row-level security still applies.
 */
export function supabaseAuthenticator(
  url: string,
  publishableKey: string,
  { cacheMs = 30_000, fetchFn = fetch }: { cacheMs?: number; fetchFn?: typeof fetch } = {},
): Authenticate {
  const cache = new Map<string, { expires: number; identity: Identity }>();
  const base = url.replace(/\/$/, "");

  const get = async <T>(path: string, token: string): Promise<T> => {
    let response: Response;
    try {
      response = await fetchFn(`${base}${path}`, {
        headers: { apikey: publishableKey, Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new AppError(503, "login_unavailable", "The login service is not reachable. Try again shortly.");
    }
    if (response.status === 401 || response.status === 403) throw unauthenticated();
    if (!response.ok) {
      throw new AppError(503, "login_unavailable", "The login service is not reachable. Try again shortly.");
    }
    return await response.json() as T;
  };

  return async (token, orgId) => {
    const key = createHash("sha256").update(`${orgId}:${token}`).digest("hex");
    const now = Date.now();
    const hit = cache.get(key);
    if (hit && hit.expires > now) return hit.identity;

    const user = await get<LoginUser | null>("/auth/v1/user", token);
    if (!user?.id) throw unauthenticated();
    const query = new URLSearchParams({
      select: "role", org_id: `eq.${orgId}`, user_id: `eq.${user.id}`, status: "eq.active",
    });
    const members = await get<{ role: string }[]>(`/rest/v1/org_members?${query}`, token);
    if (!Array.isArray(members) || !members[0]?.role) return null;

    const identity: Identity = {
      userId: user.id,
      userName: user.user_metadata?.full_name || user.email || user.id,
      orgId,
      role: members[0].role,
    };
    for (const [k, v] of cache) if (v.expires <= now) cache.delete(k);
    cache.set(key, { expires: now + cacheMs, identity });
    return identity;
  };
}
