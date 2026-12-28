import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { Button, useSubmit } from "./ui";

// Back from Google, the address ends in #google=<word>.
const GOOGLE_SAYS: Record<string, string> = {
  cancelled: "Google sign-in was cancelled.",
  expired: "That took too long, or cookies are blocked. Try again.",
  failed: "Google sign-in didn't work. Try again, or use your email and password.",
  other: "That email's account uses a different Google account.",
  noaccount: "There's no Shopkeep account for that Google email.",
};
const wordFromGoogle = () => /^#google=(\w+)$/.exec(location.hash)?.[1] ?? "";

export function Login({ message = "", onSignedIn }: { message?: string; onSignedIn: () => Promise<void> }) {
  const [word] = useState(wordFromGoogle);
  const [google, setGoogle] = useState(false);
  const [linking, setLinking] = useState(""); // the email whose password we need once
  const [error, setError] = useState(word && word !== "link" ? (GOOGLE_SAYS[word] ?? GOOGLE_SAYS.failed) : "");
  useEffect(() => {
    if (word) history.replaceState(null, "", location.pathname);
    api<{ google: boolean }>("/config").then((c) => setGoogle(c.google), () => {}); // no button if this fails
    if (word === "link") api<{ email: string }>("/auth/google/pending").then((p) => setLinking(p.email), (err: Error) => setError(err.message));
  }, [word]);
  const { busy, onSubmit } = useSubmit(async (v) => {
    setError("");
    try {
      await api(linking ? "/auth/google/link" : "/auth/login", "POST", v);
      await onSignedIn();
    } catch (err) {
      setError((err as Error).message);
    }
  });
  return (
    <main className="auth">
      <div className="auth-card">
        <div className="auth-brand wordmark">shopkeep</div>
        <h1>{linking ? "Connect Google" : "Admin sign in"}</h1>
        {linking && <p className="muted">Enter the Shopkeep password for {linking} once. After that, Google signs you in.</p>}
        {google && !linking && (
          <>
            <a className="btn google wide" href="/auth/google/start?to=admin"><GoogleLogo />Continue with Google</a>
            <div className="or">or</div>
          </>
        )}
        <form onSubmit={onSubmit}>
          {!linking && <label>Email<input name="email" type="email" required autoComplete="username" /></label>}
          <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
          <p className="form-error" role="alert">{error || message}</p>
          <Button type="submit" kind="primary" className="wide" busy={busy}>{linking ? "Connect and sign in" : "Sign in"}</Button>
        </form>
      </div>
    </main>
  );
}

const GoogleLogo = () => (
  <svg viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
  </svg>
);
