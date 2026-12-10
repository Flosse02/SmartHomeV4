// app/api/google/route.ts — the server-held Google account the calendar uses.
// GET → { connected, email, name } (never a token). DELETE disconnects it
// (revokes at Google and forgets the tokens); every screen hears `google_updated`.
// Signing in happens at http://localhost:3000/signin on the Pi (see lib/googleAccount.ts).
import { NextResponse } from "next/server";
import { disconnectGoogle, getGoogleAccount } from "@/lib/googleAccount";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await getGoogleAccount());
}

export async function DELETE() {
  await disconnectGoogle();
  return NextResponse.json(await getGoogleAccount());
}
