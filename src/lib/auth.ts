import type { NextAuthOptions, Session } from "next-auth";
import { getServerSession } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import CredentialsProvider from "next-auth/providers/credentials";
import { NextResponse } from "next/server";
import { isEmailAllowed } from "@/lib/allowlist";

const isLocalDevLoginEnabled =
  process.env.NODE_ENV !== "production" &&
  process.env.ENABLE_LOCAL_DEV_LOGIN === "true";

const providers: NextAuthOptions["providers"] = [];

if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  providers.push(
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      authorization: {
        params: {
          prompt: "select_account",
        },
      },
    })
  );
} else if (process.env.NODE_ENV === "production") {
  // Always keep GoogleProvider registered in production config so NextAuth
  // surfaces a clear configuration error rather than an empty provider list.
  providers.push(
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    })
  );
}

if (isLocalDevLoginEnabled) {
  providers.push(
    CredentialsProvider({
      id: "local-dev",
      name: "Local Dev Sign-In",
      credentials: {
        email: { label: "Email", type: "email" },
        name: { label: "Name", type: "text" },
      },
      async authorize(credentials) {
        const email = credentials?.email?.trim().toLowerCase();
        if (!email) return null;
        // Return candidate user; callbacks.signIn enforces ALLOWED_EMAILS.
        return {
          id: email,
          email,
          name: credentials?.name?.trim() || email.split("@")[0],
        };
      },
    })
  );
}

export const authOptions: NextAuthOptions = {
  providers,
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  pages: {
    signIn: "/signin",
    error: "/signin",
  },
  callbacks: {
    async signIn({ user }) {
      return isEmailAllowed(user?.email);
    },
    async jwt({ token, user }) {
      if (user?.email) {
        token.email = user.email.trim().toLowerCase();
      }
      if (token.email && !isEmailAllowed(token.email)) {
        return { ...token, email: undefined, authorized: false };
      }
      return { ...token, authorized: true };
    },
    async session({ session, token }) {
      if (!token.authorized || !isEmailAllowed(token.email)) {
        return { ...session, user: undefined } as unknown as Session;
      }
      if (session.user) {
        session.user.email = token.email ?? session.user.email;
      }
      return session;
    },
  },
};

export async function getSession(): Promise<Session | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email || !isEmailAllowed(session.user.email)) {
    return null;
  }
  return session;
}

export async function requireApiSession(): Promise<
  { session: Session; response: null } | { session: null; response: NextResponse }
> {
  const session = await getSession();
  if (!session) {
    return {
      session: null,
      response: NextResponse.json(
        { error: "Unauthorized. Sign in with an allowed household account." },
        { status: 401 }
      ),
    };
  }
  return { session, response: null };
}
