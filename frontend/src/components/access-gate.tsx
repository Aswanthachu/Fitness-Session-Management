"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Activity } from "lucide-react";
import Dashboard from "./dashboard";
import TrainerManagement from "./trainer-management";
import { Skeleton } from "./ui/skeleton";

type Account = { email: string; role: "admin" | "viewer" };
const marker = { "X-Formline-Request": "1" };

export default function AccessGate({ section = "dashboard" }: { section?: "dashboard" | "trainers" }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/auth/me", { signal: controller.signal })
      .then(async (response) => {
        if (response.ok) setAccount((await response.json()).data);
        else if (response.status !== 401)
          setError("Cannot check your session. Try signing in again.");
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Cannot reach Formline. Try again.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    const expire = () => {
      setAccount(null);
      setError("Your session ended. Sign in again.");
    };
    window.addEventListener("formline:unauthorized", expire);
    return () => {
      controller.abort();
      window.removeEventListener("formline:unauthorized", expire);
    };
  }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { ...marker, "Content-Type": "application/json" },
        body: JSON.stringify({
          email: fields.get("email"),
          password: fields.get("password"),
        }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error?.message || "Sign-in failed. Try again.");
      setAccount(result.data);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Sign-in failed. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    const response = await fetch("/api/auth/logout", {
      method: "POST",
      headers: marker,
    });
    if (!response.ok) throw new Error("Could not sign out. Try again.");
    setAccount(null);
  }

  if (account && section === "trainers")
    return <TrainerManagement canWrite={account.role === "admin"} onSignOut={signOut} />;
  if (account)
    return (
      <Dashboard canWrite={account.role === "admin"} onSignOut={signOut} />
    );
  return (
    <main className="access-screen">
      <section className="access-panel" aria-labelledby="access-title">
        <span className="brand-mark" aria-hidden="true">
          <Activity size={23} />
        </span>
        <p className="section-kicker">FORMLINE</p>
        <h1 id="access-title">Sign in</h1>
        <p>Use your workspace account to open the training schedule.</p>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        {checking ? (
          <>
            <p className="sr-only" role="status">Checking your session...</p>
            <div className="access-form" aria-hidden="true">
              {["email", "password"].map((field) => (
                <div className="skeleton-stack" key={field}>
                  <Skeleton width="68px" />
                  <Skeleton width="100%" height="44px" />
                </div>
              ))}
              <Skeleton width="100%" height="44px" className="skeleton-pill" />
            </div>
          </>
        ) : (
          <form onSubmit={signIn} className="access-form">
            <label>
              Email
              <input
                type="email"
                name="email"
                autoComplete="username"
                required
                maxLength={254}
              />
            </label>
            <label>
              Password
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                required
                maxLength={128}
              />
            </label>
            <button type="submit" className="primary" disabled={busy}>
              {busy ? "Signing in..." : "Sign in"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
