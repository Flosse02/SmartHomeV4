// app/api/calendar/route.ts — Google Calendar events for the connected account
// (lib/googleAccount.ts), so it works from any device, not only the browser that signed in.
import { calendarFetch } from "@/lib/googleAccount";

export const dynamic = "force-dynamic";

const isoOrNull = (v: string | null) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);

async function forward(path: string, init?: RequestInit) {
  try {
    return await calendarFetch(path, init);
  } catch {
    return Response.json({ error: "Google Calendar unreachable" }, { status: 502 });
  }
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const start = isoOrNull(q.get("start"));
  const end = isoOrNull(q.get("end"));
  const now = new Date();
  const params = new URLSearchParams({
    maxResults: start && end ? "250" : "50",
    orderBy: "startTime",
    singleEvents: "true",
    timeMin: start ?? new Date(now.getFullYear(), now.getMonth(), 1).toISOString(),
  });
  if (start && end) params.set("timeMax", end);

  const res = await forward(`calendars/primary/events?${params}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return Response.json(data, { status: res.status });
  return Response.json(data.items ?? []);
}

export async function POST(req: Request) {
  const body = await req.json();
  const res = await forward("calendars/primary/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return Response.json(data, { status: res.status });
}
