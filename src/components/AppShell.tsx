import type { ReactNode } from "react";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";

export async function AppShell({ children }: { children: ReactNode }) {
  const session = await getSession();

  return (
    <div className="min-h-dvh flex flex-col bg-[#FAFAF8]">
      {session?.user?.email && (
        <Navbar userEmail={session.user.email} userName={session.user.name} />
      )}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {children}
      </main>
    </div>
  );
}
