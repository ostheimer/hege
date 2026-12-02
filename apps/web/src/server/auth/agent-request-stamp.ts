/**
 * Stempel für Agent-Anfragen. Die Middleware setzt ihn für jede `/api`-Anfrage mit
 * Agent-Schlüssel und entfernt von außen mitgeschickte Werte. Die Signatur (HMAC mit
 * `AUTH_TOKEN_SECRET`) verhindert, dass ein Aufrufer auf Wegen ohne Middleware Methode,
 * Pfad oder Anfrage-Kennung für das Protokoll vorgibt.
 *
 * Nur Web Crypto, damit das Modul in der Edge-Middleware und in Node läuft.
 */
export const AGENT_STAMP_HEADERS = {
  requestId: "x-hege-agent-request-id",
  method: "x-hege-agent-method",
  path: "x-hege-agent-path",
  signature: "x-hege-agent-signature"
} as const;

const LOCAL_AUTH_SECRET = "hege-local-auth-secret-change-me";

export interface AgentRequestStamp {
  requestId: string;
  method: string;
  path: string;
}

/** Gleiche Regel wie `getServerEnv().authTokenSecret`, ohne Node-Abhängigkeiten. */
export function resolveStampSecret(): string | undefined {
  const value = process.env.AUTH_TOKEN_SECRET?.trim();

  if (value) {
    return value;
  }

  return process.env.VERCEL_ENV ? undefined : LOCAL_AUTH_SECRET;
}

export async function createAgentRequestStamp(
  request: { method: string; path: string },
  secret: string
): Promise<Record<string, string>> {
  const requestId = crypto.randomUUID();
  const method = request.method.toUpperCase();
  const signature = await sign(secret, payload(requestId, method, request.path));

  return {
    [AGENT_STAMP_HEADERS.requestId]: requestId,
    [AGENT_STAMP_HEADERS.method]: method,
    [AGENT_STAMP_HEADERS.path]: request.path,
    [AGENT_STAMP_HEADERS.signature]: signature
  };
}

export async function readAgentRequestStamp(
  headers: Pick<Headers, "get">,
  secret: string
): Promise<AgentRequestStamp | undefined> {
  const requestId = headers.get(AGENT_STAMP_HEADERS.requestId);
  const method = headers.get(AGENT_STAMP_HEADERS.method);
  const path = headers.get(AGENT_STAMP_HEADERS.path);
  const signature = headers.get(AGENT_STAMP_HEADERS.signature);

  if (!requestId || !method || !path || !signature) {
    return undefined;
  }

  const expected = await sign(secret, payload(requestId, method, path));

  return constantTimeEqual(expected, signature) ? { requestId, method, path } : undefined;
}

function payload(requestId: string, method: string, path: string) {
  return `hege-agent-stamp:v1:${JSON.stringify([requestId, method, path])}`;
}

async function sign(secret: string, value: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));

  return Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) {
    return false;
  }

  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }

  return difference === 0;
}
