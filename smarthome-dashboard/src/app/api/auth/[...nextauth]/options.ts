import GoogleProvider from "next-auth/providers/google";
import type { NextAuthOptions } from "next-auth";
import { saveGoogleAccount } from "@/lib/googleAccount";

// Sign-in only works at http://localhost:3000 on the Pi (Google refuses a LAN IP
// as a redirect). The tokens go straight to the server-side store in
// lib/googleAccount.ts, which every device's calendar uses; the browser session
// cookie carries no Google tokens.
export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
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
};
