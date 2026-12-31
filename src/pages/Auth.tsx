import { FormEvent, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Box } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

/** Sign in. At /set-password#token it instead lets the holder of a one-time link choose a password. */
export default function Auth() {
  const { user, signIn, setPassword } = useAuth();
  const navigate = useNavigate();
  const { pathname, hash } = useLocation();
  const choosing = pathname === "/set-password";
  const link = hash.slice(1);
  const [email, setEmail] = useState("");
  const [password, setPasswordText] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (user && !choosing) return <Navigate to="/inventory" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (choosing && password !== again) return setError("The two passwords are not the same");
    setError("");
    setBusy(true);
    try {
      await (choosing ? setPassword(link, password) : signIn(email, password));
      navigate("/inventory", { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sr min-h-screen flex items-center justify-center p-4">
      <form onSubmit={submit} className="card pad w-full max-w-sm space-y-4">
        <div className="flex items-center gap-2 text-xl font-bold"><Box className="h-6 w-6" /> StockNest</div>
        <h1>{choosing ? "Choose your password" : "Sign in"}</h1>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {!choosing && (
          <label className="block">Email
            <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
        )}
        <label className="block">{choosing ? "New password (at least 8 characters)" : "Password"}
          <input type="password" autoComplete={choosing ? "new-password" : "current-password"} required
            minLength={choosing ? 8 : 1} value={password} onChange={(e) => setPasswordText(e.target.value)} />
        </label>
        {choosing && (
          <label className="block">Type it again
            <input type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />
          </label>
        )}
        <button className="btn main w-full" disabled={busy || (choosing && !link)}>
          {busy ? "Please wait..." : choosing ? "Save password and sign in" : "Sign in"}
        </button>
        {!choosing && <p className="muted">Forgot your password? Ask your admin for a new password link.</p>}
      </form>
    </div>
  );
}
