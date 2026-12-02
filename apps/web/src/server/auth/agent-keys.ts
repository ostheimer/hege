import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import type { Role } from "@hege/domain";

import { RouteError } from "../http/errors";

/**
 * Agent-Schlüssel: `hege_agent_<16 Hex-Zeichen Kennung>_<Geheimnis base64url>`.
 * Die Kennung dient zum Nachschlagen, gespeichert wird nur der SHA-256-Hash des Geheimnisses.
 * Das Geheimnis hat 256 Bit Zufall, daher genügt ein schneller Hash.
 */
export const AGENT_KEY_PREFIX = "hege_agent_";
export const AGENT_KEY_DEFAULT_DAYS = 90;
export const AGENT_KEY_MAX_DAYS = 365;

/**
 * Rollen, die ein Agent-Konto haben darf. Keine Verwaltungsrollen für Mitglieder oder Plattform,
 * damit ein Agent weder Einladungen erzeugen noch Rechte vergeben kann.
 */
export const AGENT_ALLOWED_ROLES: readonly Role[] = ["ausgeher", "jaeger", "schriftfuehrer"];

const KEY_PATTERN = /^hege_agent_([0-9a-f]{16})_([A-Za-z0-9_-]{43,128})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface GeneratedAgentKey {
  id: string;
  secret: string;
  token: string;
}

export function generateAgentKey(): GeneratedAgentKey {
  const id = randomBytes(8).toString("hex");
  const secret = randomBytes(32).toString("base64url");

  return { id, secret, token: `${AGENT_KEY_PREFIX}${id}_${secret}` };
}

export function isAgentKeyToken(token: string) {
  return token.startsWith(AGENT_KEY_PREFIX);
}

export function parseAgentKey(token: string): { id: string; secret: string } | undefined {
  const match = KEY_PATTERN.exec(token);

  return match ? { id: match[1]!, secret: match[2]! } : undefined;
}

export function hashAgentSecret(secret: string) {
  return createHash("sha256").update(secret, "utf8").digest("hex");
}

export function verifyAgentSecret(secret: string, storedHash: string) {
  const expected = Buffer.from(storedHash, "hex");
  const received = Buffer.from(hashAgentSecret(secret), "hex");

  return expected.length === received.length && timingSafeEqual(expected, received);
}

export function resolveAgentKeyExpiry(days: number | undefined, now: Date = new Date()) {
  const value = days ?? AGENT_KEY_DEFAULT_DAYS;

  if (!Number.isInteger(value) || value < 1 || value > AGENT_KEY_MAX_DAYS) {
    throw new RouteError(
      `Die Gültigkeit muss zwischen 1 und ${AGENT_KEY_MAX_DAYS} Tagen liegen.`,
      400,
      "validation-error"
    );
  }

  return new Date(now.getTime() + value * DAY_MS).toISOString();
}

export interface AgentKeyUsability {
  revokedAt: string | null;
  expiresAt: string;
  userDisabledAt: string | null;
  membershipUserId: string;
  userId: string;
  role: Role;
}

export function assertAgentKeyUsable(key: AgentKeyUsability, now: Date = new Date()) {
  if (key.revokedAt) {
    throw new RouteError("Agent-Schlüssel wurde widerrufen.", 401, "unauthenticated");
  }

  if (new Date(key.expiresAt).getTime() <= now.getTime()) {
    throw new RouteError("Agent-Schlüssel ist abgelaufen.", 401, "unauthenticated");
  }

  if (key.userDisabledAt || key.membershipUserId !== key.userId) {
    throw new RouteError("Anmeldung erforderlich.", 401, "unauthenticated");
  }

  // Wurde die Rolle nachträglich über die Benutzerverwaltung erhöht, verliert der Schlüssel seine Wirkung.
  if (!AGENT_ALLOWED_ROLES.includes(key.role)) {
    throw new RouteError("Diese Rolle ist für Agent-Konten nicht zulässig.", 403, "forbidden");
  }
}
