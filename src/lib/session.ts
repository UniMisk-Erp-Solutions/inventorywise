/** The signed-in session. The token is the only thing kept in the browser. */
const KEY = "stocknest.session";
export const SIGNED_OUT = "stocknest:signed-out";

export const getToken = () => localStorage.getItem(KEY);
export const setToken = (token: string | null) => {
  if (token) localStorage.setItem(KEY, token);
  else localStorage.removeItem(KEY);
};

/** The server says the session is over: forget it and let the app show the sign-in page. */
export function sessionEnded() {
  setToken(null);
  window.dispatchEvent(new Event(SIGNED_OUT));
}

export async function authRequest<T>(path: string, body?: object): Promise<T> {
  const token = getToken();
  let response: Response;
  try {
    response = await fetch(`/api/auth${path}`, {
      method: body ? "POST" : "GET",
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error("The server cannot be reached. Check your connection and try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && data?.error?.code === "unauthenticated") sessionEnded();
    throw new Error(data?.error?.message ?? "The server is not available right now.");
  }
  return data as T;
}
