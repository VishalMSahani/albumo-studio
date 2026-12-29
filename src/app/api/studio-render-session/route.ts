import { NextRequest, NextResponse } from "next/server";
import { config } from "@/lib/config";
import { renderCookieName } from "@/lib/studio-server";

export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  const respond = (status: number) =>
    new NextResponse(null, { status, headers });
  if (
    request.headers.get("sec-fetch-site") !== "same-origin" ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return respond(403);
  let grant: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 4200) return respond(413);
    grant = JSON.parse(raw).grant;
  } catch {
    return respond(400);
  }
  const response = respond(204);
  const cookie = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  };
  if (grant === null) {
    response.cookies.set(renderCookieName, "", { ...cookie, maxAge: 0 });
    return response;
  }
  if (typeof grant !== "string" || !/^[\w.-]{1,4096}$/.test(grant))
    return respond(400);
  try {
    const check = await fetch(
      config.apiOrigin + "/api/studio/projects/render-session",
      {
        headers: { Authorization: "StudioRead " + grant },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(3500),
      },
    );
    if (!check.ok) return respond(401);
  } catch {
    return respond(503);
  }
  response.cookies.set(renderCookieName, grant, { ...cookie, maxAge: 10 * 60 });
  return response;
}
