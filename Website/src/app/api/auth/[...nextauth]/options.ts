import GoogleProvider from "next-auth/providers/google";
import type { NextAuthOptions } from "next-auth";
import { saveGoogleAccount } from "@/lib/googleAccount";
import { env } from "@/lib/env";
import { ensureAuthSecret } from "@/lib/serverConfig";

// Sign-in only works at http://localhost:3000 on the Pi (Google refuses a LAN IP
// as a redirect). The tokens go straight to the server-side store in
// lib/googleAccount.ts, which every device's calendar uses; the browser session
// cookie carries no Google tokens.
// Built per request (route.ts) so a Google client id/secret saved in Settings →
// Connections works straight away; the session secret is made on first use.
export const authOptions = (): NextAuthOptions => ({
  secret: ensureAuthSecret(),
  providers: [
    GoogleProvider({
      clientId: env('GOOGLE_CLIENT_ID'),
      clientSecret: env('GOOGLE_CLIENT_SECRET'),
      authorization: {
        params: {
          access_type: "offline",
          prompt: "consent",
          scope: "openid email profile https://www.googleapis.com/auth/calendar.events",
        },
      },
    }),
  ],
  callbacks: {
    async jwt({ token, account }) {
      if (account) {
        await saveGoogleAccount({
          refreshToken: account.refresh_token,
          accessToken: account.access_token,
          expiresAt: account.expires_at,
          email: token.email,
          name: token.name,
        });
      }
      // Drop anything an older version kept in the cookie.
      const { accessToken, refreshToken, accessTokenExpires, error, ...rest } = token; // eslint-disable-line @typescript-eslint/no-unused-vars
      return rest;
    },
  },
});
