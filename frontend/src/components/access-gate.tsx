"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { accountQuery, apiRequest, type Account } from "../lib/api-client";
import { useWorkspaceUi } from "./providers";
import { Activity } from "lucide-react";
import Dashboard from "./dashboard";
import TrainerManagement from "./trainer-management";
import { Skeleton } from "./ui/skeleton";

type Credentials = { email: string; password: string };

export default function AccessGate({ section = "dashboard" }: { section?: "dashboard" | "trainers" }) {
  const client = useQueryClient();
  const resetUi = useWorkspaceUi((state) => state.reset);
  const { data: account, isPending: checking, error: checkError } = useQuery(accountQuery);
  const [expired, setExpired] = useState(false);
  const { register, handleSubmit, reset } = useForm<Credentials>();

  useEffect(() => {
    const expire = () => {
      void client.cancelQueries({ queryKey: accountQuery.queryKey });
      client.setQueryData(accountQuery.queryKey, null);
      client.removeQueries({ queryKey: ["workspace"] });
      resetUi();
      setExpired(true);
    };
    window.addEventListener("formline:unauthorized", expire);
    return () => window.removeEventListener("formline:unauthorized", expire);
  }, [client, resetUi]);

  const signIn = useMutation({
    gcTime: 0,
    mutationFn: (body: Credentials) => apiRequest<Account>("/auth/login", { method: "POST", body }),
    onSuccess: async (account) => {
      await client.cancelQueries({ queryKey: accountQuery.queryKey });
      client.setQueryData(accountQuery.queryKey, account);
      reset();
      signIn.reset();
    },
  });
  const signOut = useMutation({
    mutationFn: () => apiRequest<void>("/auth/logout", { method: "POST" }),
    onSuccess: async () => {
      await client.cancelQueries({ queryKey: accountQuery.queryKey });
      client.setQueryData(accountQuery.queryKey, null);
      client.removeQueries({ queryKey: ["workspace"] });
      resetUi();
      signIn.reset();
    },
  });
  const busy = signIn.isPending;
  const error = signIn.error?.message ?? (expired ? "Your session ended. Sign in again." : checkError?.message);

  if (account && section === "trainers")
    return <TrainerManagement canWrite={account.role === "admin"} onSignOut={signOut.mutateAsync} />;
  if (account)
    return (
      <Dashboard canWrite={account.role === "admin"} onSignOut={signOut.mutateAsync} />
    );
  return (
    <main className="min-h-dvh grid place-items-center p-4.5 [background:radial-gradient(ellipse_at_50%_0%,_#173b4b,_transparent_65%),_var(--canvas)]">
      <section className="access-panel w-[min(100%,_420px)] p-[clamp(23px,_6vw,_40px)] border border-ui-line rounded-panel bg-ui-panel" aria-labelledby="access-title">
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
            <div className="access-form grid gap-3" aria-hidden="true">
              {["email", "password"].map((field) => (
                <div className="skeleton-stack grid gap-1.25 min-w-0" key={field}>
                  <Skeleton width="68px" />
                  <Skeleton width="100%" height="44px" />
                </div>
              ))}
              <Skeleton width="100%" height="44px" className="skeleton-pill" />
            </div>
          </>
        ) : (
          <form onSubmit={handleSubmit((values) => { setExpired(false); signIn.mutate(values); })} className="access-form grid gap-3">
            <label>
              Email
              <input
                type="email"
                {...register("email", { required: true, maxLength: 254 })}
                autoComplete="username"
                required
                maxLength={254}
              />
            </label>
            <label>
              Password
              <input
                type="password"
                {...register("password", { required: true, maxLength: 128 })}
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
