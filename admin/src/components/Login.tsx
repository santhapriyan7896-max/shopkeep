import { useState } from "react";
import { api } from "../lib/api";
import { Button, useSubmit } from "./ui";

export function Login({ message = "", onSignedIn }: { message?: string; onSignedIn: () => Promise<void> }) {
  const [error, setError] = useState("");
  const { busy, onSubmit } = useSubmit(async (v) => {
    setError("");
    try {
      await api("/auth/login", "POST", v);
      await onSignedIn();
    } catch (err) {
      setError((err as Error).message);
    }
  });
  return (
    <main className="auth">
      <div className="auth-card">
        <div className="auth-brand wordmark">shopkeep</div>
        <h1>Admin sign in</h1>
        <form onSubmit={onSubmit}>
          <label>Email<input name="email" type="email" required autoComplete="username" /></label>
          <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
          <p className="form-error" role="alert">{error || message}</p>
          <Button type="submit" kind="primary" className="wide" busy={busy}>Sign in</Button>
        </form>
      </div>
    </main>
  );
}
