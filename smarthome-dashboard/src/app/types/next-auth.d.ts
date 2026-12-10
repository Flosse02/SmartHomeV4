import "next-auth";

// Google tokens live on the server (lib/googleAccount.ts), not in the session.
// The old cookie fields are listed only so the jwt callback can strip them.
declare module "next-auth/jwt" {
  interface JWT {
    accessToken?: string;
    refreshToken?: string;
    accessTokenExpires?: number;
    error?: string;
  }
}
