"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, Home, Lock, ShieldCheck } from "lucide-react";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";

interface SignInClientProps {
  googleConfigured: boolean;
  localDevLoginEnabled: boolean;
}

export function SignInClient({
  googleConfigured,
  localDevLoginEnabled,
}: SignInClientProps) {
  const searchParams = useSearchParams();
  const error = searchParams.get("error");
  const callbackUrl = searchParams.get("callbackUrl") || "/";

  const [email, setEmail] = useState("");
  const [devError, setDevError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleDevSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setDevError(null);
    setSubmitting(true);
    try {
      const res = await signIn("local-dev", {
        email: email.trim(),
        callbackUrl,
        redirect: false,
      });
      if (res?.error) {
        setDevError(
          "This email is not in ALLOWED_EMAILS. Access denied by household allowlist."
        );
      } else if (res?.url) {
        window.location.href = res.url;
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[82dvh] max-w-md flex-col items-center justify-center px-4">
      <div className="mb-3 flex w-full justify-end">
        <ThemeSwitcher showLabel />
      </div>
      <div className="w-full rounded-card border border-hairline bg-card p-8 shadow-[var(--shadow-card)]">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-control bg-brand text-brand-fg">
            <Home className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-xl tracking-tight text-ink">
              Renovation Command Center
            </h1>
            <p className="text-[10.5px] uppercase tracking-[0.09em] text-ink-muted">
              Kitchen &amp; Master Bathroom Remodel
            </p>
          </div>
        </div>

        <p className="mb-5 text-sm leading-relaxed text-ink-secondary">
          Private household workspace for contractor agreements, layout PDFs,
          appliance specs, and the relocation timeline. Sign in with an
          authorized Google account listed in{" "}
          <code className="rounded bg-subtle px-1.5 py-0.5 font-mono text-xs text-ink">
            ALLOWED_EMAILS
          </code>
          .
        </p>

        {(error || devError) && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-control border border-danger-border bg-danger-soft p-3 text-sm text-danger"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              {devError ||
                (error === "AccessDenied"
                  ? "Your Google account is not on the authorized household allowlist."
                  : "Sign-in failed. Please verify your household account and try again.")}
            </div>
          </div>
        )}

        {googleConfigured && (
          <button
            type="button"
            onClick={() => signIn("google", { callbackUrl })}
            className="flex w-full items-center justify-center gap-2.5 rounded-button bg-accent px-4 py-2.5 text-sm font-medium text-on-solid transition-colors hover:bg-accent-hover"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Sign in with Google</span>
          </button>
        )}

        {!googleConfigured && !localDevLoginEnabled && (
          <div className="rounded-control border border-hairline bg-elevated p-3.5 text-xs text-ink-secondary">
            Set <code className="font-mono text-ink">GOOGLE_CLIENT_ID</code>,{" "}
            <code className="font-mono text-ink">GOOGLE_CLIENT_SECRET</code>,{" "}
            <code className="font-mono text-ink">NEXTAUTH_SECRET</code>, and{" "}
            <code className="font-mono text-ink">ALLOWED_EMAILS</code> in your
            environment variables to enable Google OAuth sign-in.
          </div>
        )}

        {localDevLoginEnabled && (
          <form
            onSubmit={handleDevSignIn}
            className={`${googleConfigured ? "mt-6 border-t border-hairline pt-5" : ""} space-y-3`}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-terracotta">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Local Dev Sign-In (Still checks ALLOWED_EMAILS)</span>
            </div>
            <div>
              <label
                htmlFor="dev-email"
                className="mb-1 block text-xs font-medium text-ink-secondary"
              >
                Household Email
              </label>
              <input
                id="dev-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="homeowner@example.com"
                autoComplete="email"
                className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
              <span className="field-error">
                Enter a valid email address (e.g. you@example.com).
              </span>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-button border border-accent-border bg-accent-soft px-4 py-2 text-sm font-medium text-accent-ink transition-colors hover:bg-accent-soft-hover disabled:opacity-60"
            >
              {submitting ? "Verifying allowlist..." : "Continue in Local Dev"}
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-[11px] text-ink-muted">
          Every page and API endpoint is gated by NextAuth &amp; household email
          allowlist.
        </p>
      </div>
    </div>
  );
}
