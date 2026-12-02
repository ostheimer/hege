import { NextResponse, type NextRequest } from "next/server";

import {
  AGENT_STAMP_HEADERS,
  createAgentRequestStamp,
  resolveStampSecret
} from "./server/auth/agent-request-stamp";

const AGENT_BEARER_PREFIX = "Bearer hege_agent_";

/**
 * Stempelt API-Anfragen mit Agent-Schlüssel (Methode, Pfad, Anfrage-Kennung) für das Protokoll.
 * Fremde Stempel-Header werden immer entfernt. Ohne gültigen Stempel lehnt der Server
 * Agent-Schlüssel ab.
 */
export async function middleware(request: NextRequest) {
  const headers = new Headers(request.headers);

  for (const name of Object.values(AGENT_STAMP_HEADERS)) {
    headers.delete(name);
  }

  const secret = resolveStampSecret();
  if (secret && headers.get("authorization")?.startsWith(AGENT_BEARER_PREFIX)) {
    const stamp = await createAgentRequestStamp(
      { method: request.method, path: request.nextUrl.pathname },
      secret
    );
    for (const [name, value] of Object.entries(stamp)) {
      headers.set(name, value);
    }
  }

  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: "/api/:path*"
};
