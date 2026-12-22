import NextAuth from "next-auth";
import type { NextRequest } from "next/server";
import { authOptions } from "./options";

// Sign-in only ever happens at http://localhost:3000 on the kiosk (Google refuses LAN IPs).
process.env.NEXTAUTH_URL ??= "http://localhost:3000";

type Ctx = { params: Promise<{ nextauth: string[] }> };
const handler = (req: NextRequest, ctx: Ctx) => NextAuth(req, ctx, authOptions());

export { handler as GET, handler as POST };
