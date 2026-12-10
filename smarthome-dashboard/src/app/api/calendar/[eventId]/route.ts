import { calendarFetch } from "@/lib/googleAccount";

const eventPath = (id: string) => `calendars/primary/events/${encodeURIComponent(id)}`;

async function forward(path: string, init?: RequestInit) {
  try {
    return await calendarFetch(path, init);
  } catch {
    return Response.json({ error: "Google Calendar unreachable" }, { status: 502 });
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const body = await req.json();
  const res = await forward(eventPath(eventId), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return Response.json(data, { status: res.status });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const res = await forward(eventPath(eventId), { method: "DELETE" });
  // Google returns 204 No Content on success
  if (res.status === 204) return new Response(null, { status: 204 });
  const data = await res.json().catch(() => ({}));
  return Response.json(data, { status: res.status });
}
