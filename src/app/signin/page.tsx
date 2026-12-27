import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { SignInClient } from "@/components/SignInClient";

export const dynamic = "force-dynamic";

export default async function SignInPage() {
  const session = await getSession();
  if (session?.user?.email) {
    redirect("/");
  }

  const googleConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );
  const localDevLoginEnabled =
    process.env.NODE_ENV !== "production" &&
    process.env.ENABLE_LOCAL_DEV_LOGIN === "true";

  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md py-24 text-center text-sm text-ink-muted">
          Loading sign-in…
        </div>
      }
    >
      <SignInClient
        googleConfigured={googleConfigured}
        localDevLoginEnabled={localDevLoginEnabled}
      />
    </Suspense>
  );
}
