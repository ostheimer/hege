import type { Role } from "@hege/domain";
import { eq } from "drizzle-orm";

import { getDb } from "../db/client";
import { agentAccounts, agentApiKeys, memberships, platformAuditLog, users } from "../db/schema";
import { getServerEnv } from "../env";
import { RouteError } from "../http/errors";
import { assertAgentKeyUsable, parseAgentKey, verifyAgentSecret } from "./agent-keys";
import { readAgentRequestStamp } from "./agent-request-stamp";
import type { SessionTokenContext } from "./tokens";

export interface AgentKeyLookup {
  mapDelegation?: boolean;
  id: string;
  secretHash: string;
  label: string;
  userId: string;
  membershipId: string;
  revierId: string;
  role: Role;
  revokedAt: string | null;
  expiresAt: string;
  userDisabledAt: string | null;
  membershipUserId: string;
}

interface MapTarget {
  userId: string;
  membershipId: string;
  revierId: string;
  role: Role;
  disabledAt: string | null;
  isAgent: boolean;
}

export interface AgentRequestUse {
  targetUserId?: string;
  targetMembershipId?: string;
  keyId: string;
  userId: string;
  membershipId: string;
  requestId: string;
  method: string;
  path: string;
  at: string;
}

export interface AgentContextDeps {
  useDemoStore: boolean;
  stampSecret: string;
  now: () => Date;
  loadKey: (id: string) => Promise<AgentKeyLookup | undefined>;
  loadTarget?: (id: string) => Promise<MapTarget | undefined>;
  recordUse: (use: AgentRequestUse) => Promise<void>;
}

/**
 * Prüft einen Agent-Schlüssel aus `Authorization: Bearer` und liefert den Kontext des
 * Agent-Kontos. Jede Anfrage wird als `agent-request` protokolliert, bevor sie weiterläuft.
 * Mehrfache Aufrufe innerhalb derselben Anfrage ergeben genau einen Protokolleintrag.
 */
export async function resolveAgentRequestContext(
  token: string,
  requestHeaders: Pick<Headers, "get">,
  deps: AgentContextDeps = createDefaultDeps()
): Promise<SessionTokenContext> {
  if (deps.useDemoStore) {
    throw unauthenticated();
  }

  const parsed = parseAgentKey(token);
  if (!parsed) {
    throw unauthenticated();
  }

  const stamp = await readAgentRequestStamp(requestHeaders, deps.stampSecret);
  if (!stamp) {
    throw unauthenticated();
  }

  const key = await deps.loadKey(parsed.id);
  if (!key || !verifyAgentSecret(parsed.secret, key.secretHash)) {
    throw unauthenticated();
  }

  const now = deps.now();
  assertAgentKeyUsable(key, now);

  const selected = requestHeaders.get("x-hege-map-membership");
  let target: MapTarget | undefined;
  if (selected !== null) {
    const forbidden = () => new RouteError("Kartenvertretung nicht erlaubt.", 403, "forbidden");
    if (!key.mapDelegation || !selected || selected.length > 200 ||
        stamp.path !== "/api/v1/revier-map" || !["GET", "PUT"].includes(stamp.method)) {
      throw forbidden();
    }
    target = await deps.loadTarget?.(selected);
    if (!target || target.membershipId !== selected || target.revierId !== key.revierId ||
        target.disabledAt || target.isAgent || target.userId === key.userId) throw forbidden();
  }

  await deps.recordUse({
    ...(target && { targetUserId: target.userId, targetMembershipId: target.membershipId }),
    keyId: key.id,
    userId: key.userId,
    membershipId: key.membershipId,
    requestId: stamp.requestId,
    method: stamp.method,
    path: stamp.path,
    at: now.toISOString()
  });

  return {
    userId: target?.userId ?? key.userId,
    membershipId: target?.membershipId ?? key.membershipId,
    revierId: key.revierId,
    role: target?.role ?? key.role,
    agent: { keyId: key.id, label: key.label, ...(target && { actorUserId: key.userId }) }
  };
}

function createDefaultDeps(): AgentContextDeps {
  const env = getServerEnv();

  return {
    useDemoStore: env.useDemoStore,
    stampSecret: env.authTokenSecret,
    now: () => new Date(),
    loadKey: loadAgentKeyFromDb,
    loadTarget: async (id) => {
      const [row] = await getDb().select({
        userId: users.id, membershipId: memberships.id, revierId: memberships.revierId,
        role: memberships.role, disabledAt: users.disabledAt, agentId: agentAccounts.userId
      }).from(memberships).innerJoin(users, eq(users.id, memberships.userId))
        .leftJoin(agentAccounts, eq(users.id, agentAccounts.userId))
        .where(eq(memberships.id, id)).limit(1);
      return row && { ...row, isAgent: row.agentId !== null };
    },
    recordUse: recordAgentUseInDb
  };
}

async function loadAgentKeyFromDb(id: string): Promise<AgentKeyLookup | undefined> {
  const [row] = await getDb()
    .select({
      id: agentApiKeys.id,
      secretHash: agentApiKeys.secretHash,
      mapDelegation: agentApiKeys.mapDelegation,
      label: agentApiKeys.label,
      userId: agentApiKeys.userId,
      membershipId: agentApiKeys.membershipId,
      revierId: memberships.revierId,
      role: memberships.role,
      revokedAt: agentApiKeys.revokedAt,
      expiresAt: agentApiKeys.expiresAt,
      userDisabledAt: users.disabledAt,
      membershipUserId: memberships.userId
    })
    .from(agentApiKeys)
    .innerJoin(memberships, eq(memberships.id, agentApiKeys.membershipId))
    .innerJoin(users, eq(users.id, agentApiKeys.userId))
    .where(eq(agentApiKeys.id, id))
    .limit(1);

  return row;
}

async function recordAgentUseInDb(use: AgentRequestUse) {
  const db = getDb();

  await db
    .insert(platformAuditLog)
    .values({
      id: `agent-request-${use.requestId}`,
      action: "agent-request",
      actorUserId: use.userId,
      targetUserId: use.targetUserId ?? use.userId,
      targetMembershipId: use.targetMembershipId ?? use.membershipId,
      agentKeyId: use.keyId,
      detail: `${use.method} ${use.path}`.slice(0, 500),
      createdAt: use.at
    })
    .onConflictDoNothing({ target: platformAuditLog.id });
  await db.update(agentApiKeys).set({ lastUsedAt: use.at }).where(eq(agentApiKeys.id, use.keyId));
}

function unauthenticated() {
  return new RouteError("Anmeldung erforderlich.", 401, "unauthenticated");
}
