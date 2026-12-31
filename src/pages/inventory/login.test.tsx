import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { AuthProvider } from "@/contexts/AuthContext";
import Auth from "@/pages/Auth";

const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const me = { user: { id: "u", email: "a@b.test", full_name: "Asha" }, organizations: [{ id: "o", name: "Demo", role: "org_admin" }] };

function show(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route path="/set-password" element={<Auth />} />
          <Route path="/inventory" element={<p>Inside</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });

it("signs in, after showing why a wrong password was refused", async () => {
  const fetchFn = vi.fn()
    .mockResolvedValueOnce(answer(401, { error: { code: "wrong_password", message: "Wrong email or password" } }))
    .mockResolvedValueOnce(answer(200, { token: "t1" }))
    .mockResolvedValueOnce(answer(200, me));
  vi.stubGlobal("fetch", fetchFn);
  show("/auth");
  await userEvent.type(screen.getByLabelText("Email"), "a@b.test");
  await userEvent.type(screen.getByLabelText("Password"), "secret12");
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Wrong email or password");
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect(await screen.findByText("Inside")).toBeInTheDocument();
  expect(localStorage.getItem("stocknest.session")).toBe("t1");
});

it("chooses a password with the token from the link", async () => {
  const fetchFn = vi.fn().mockResolvedValueOnce(answer(200, { token: "t2" })).mockResolvedValueOnce(answer(200, me));
  vi.stubGlobal("fetch", fetchFn);
  show("/set-password#link-token");
  await userEvent.type(screen.getByLabelText(/New password/), "secret123");
  await userEvent.type(screen.getByLabelText("Type it again"), "secret123");
  await userEvent.click(screen.getByRole("button", { name: "Save password and sign in" }));
  await waitFor(() => expect(screen.getByText("Inside")).toBeInTheDocument());
  expect(JSON.parse(fetchFn.mock.calls[0][1].body)).toEqual({ token: "link-token", password: "secret123" });
});
