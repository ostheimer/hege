import {
  ASSIGNABLE_MEMBER_ROLES,
  type AgentKeyListResponse,
  type AgentKeySummary,
  type CreateAgentKeyPayload,
  type CreateAgentKeyResponse,
  type PlatformAuditAction,
  type Role
} from "@hege/domain";
import { and, desc, eq, isNull } from "drizzle-orm";
import { randomBytes, randomUUID } from "node:crypto";

import { generateAgentKey, hashAgentSecret, resolveAgentKeyExpiry } from "../../auth/agent-keys";
import type { RequestContext } from "../../auth/context";
import { hashPassword } from "../../auth/passwords";
import { getDb, type HegeDb } from "../../db/client";
import {
  agentAccounts,
  agentApiKeys,
  memberships,
  platformAuditLog,
  reviere,
  users
} from "../../db/schema";
import { getServerEnv } from "../../env";
import { RouteError } from "../../http/errors";
import { toIsoTimestamp } from "../../http/timestamps";
import { assertPlatformAdminContext } from "../platform-users/service";

const AGENT_EMAIL_DOMAIN = "agents.hege.invalid";
const AGENT_ROLES: readonly Role[] = ASSIGNABLE_MEMBER_ROLES.filter((role) => role !== "platform-admin");

// ---------------------------------------------------------------------------
// Plattform-Admin-API (nur Plattform-Admins, nie mit Agent-Schlüssel)
// ---------------------------------------------------------------------------

export async function listAgentKeysForAdmin(context: RequestContext): Promise<AgentKeyListResponse> {
  assertPlatformAdminContext(context);
  assertDatabaseStore();

  return { keys: await listAgentKeys(getDb()) };
}

export async function createAgentKeyForAdmin(
  context: RequestContext,
  payload: CreateAgentKeyPayload
): Promise<CreateAgentKeyResponse> {
  assertPlatformAdminContext(context);
  assertDatabaseStore();

  return issueAgentKey(getDb(), { ...payload, actorUserId: context.userId });
}

export async function revokeAgentKeyForAdmin(context: RequestContext, keyId: string): Promise<AgentKeySummary> {
  assertPlatformAdminContext(context);
  assertDatabaseStore();

  return revokeAgentKey(getDb(), { keyId, actorUserId: context.userId });
}

// ---------------------------------------------------------------------------
// Kernfunktionen (auch vom Verwaltungsskript genutzt, Akteur wird explizit übergeben)
// ---------------------------------------------------------------------------

export interface CreateAgentAccountInput {
  actorUserId: string;
  name: string;
  revierId: string;
  role: Role;
  now?: Date;
}

export async function createAgentAccount(db: HegeDb, input: CreateAgentAccountInput) {
  const name = input.name.trim();
  if (!name) {
    throw new RouteError("Name ist erforderlich.", 400, "validation-error");
  }
  if (!AGENT_ROLES.includes(input.role)) {
    throw new RouteError("Diese Rolle ist für Agent-Konten nicht zulässig.", 400, "validation-error");
  }

  const [revier] = await db.select({ id: reviere.id }).from(reviere).where(eq(reviere.id, input.revierId)).limit(1);
  if (!revier) {
    throw new RouteError("Revier wurde nicht gefunden.", 404, "not-found");
  }

  const createdAt = (input.now ?? new Date()).toISOString();
  const suffix = randomBytes(4).toString("hex");
  const userId = `agent-${suffix}`;
  const membershipId = `membership-agent-${suffix}`;

  await db.transaction(async (tx) => {
    await tx.insert(users).values({
      id: userId,
      name,
      phone: "",
      email: `${userId}@${AGENT_EMAIL_DOMAIN}`,
      username: userId,
      // Unbekannte Zufalls-PIN: Agent-Konten melden sich nie mit E-Mail und PIN an.
      passwordHash: hashPassword(randomBytes(32).toString("hex"))
    });
    await tx.insert(memberships).values({
      id: membershipId,
      userId,
      revierId: input.revierId,
      role: input.role,
      functionLabel: "Agent",
      jagdzeichen: "AGENT"
    });
    await tx.insert(agentAccounts).values({ userId, createdByUserId: input.actorUserId, createdAt });
    await tx.insert(platformAuditLog).values(
      auditValues({
        action: "agent-account-created",
        actorUserId: input.actorUserId,
        targetUserId: userId,
        targetMembershipId: membershipId,
        createdAt
      })
    );
  });

  return { userId, membershipId };
}

export interface IssueAgentKeyInput extends CreateAgentKeyPayload {
  actorUserId: string;
  now?: Date;
}

export async function issueAgentKey(db: HegeDb, input: IssueAgentKeyInput): Promise<CreateAgentKeyResponse> {
  const label = input.label?.trim();
  if (!label || label.length > 120) {
    throw new RouteError("Bezeichnung ist erforderlich (höchstens 120 Zeichen).", 400, "validation-error");
  }

  const now = input.now ?? new Date();
  const expiresAt = resolveAgentKeyExpiry(input.expiresInDays, now);

  const [membership] = await db
    .select({ id: memberships.id, userId: memberships.userId, agentUserId: agentAccounts.userId })
    .from(memberships)
    .leftJoin(agentAccounts, eq(agentAccounts.userId, memberships.userId))
    .where(eq(memberships.id, input.membershipId))
    .limit(1);

  if (!membership) {
    throw new RouteError("Mitgliedschaft wurde nicht gefunden.", 404, "not-found");
  }
  if (!membership.agentUserId) {
    throw new RouteError("Agent-Schlüssel gibt es nur für Agent-Konten.", 409, "conflict");
  }

  const generated = generateAgentKey();
  const createdAt = now.toISOString();

  await db.transaction(async (tx) => {
    await tx.insert(agentApiKeys).values({
      id: generated.id,
      userId: membership.userId,
      membershipId: membership.id,
      label,
      secretHash: hashAgentSecret(generated.secret),
      createdByUserId: input.actorUserId,
      createdAt,
      expiresAt
    });
    await tx.insert(platformAuditLog).values(
      auditValues({
        action: "agent-key-created",
        actorUserId: input.actorUserId,
        targetUserId: membership.userId,
        targetMembershipId: membership.id,
        agentKeyId: generated.id,
        detail: label,
        createdAt
      })
    );
  });

  return { key: await loadAgentKeySummary(db, generated.id), secret: generated.token };
}

export async function revokeAgentKey(
  db: HegeDb,
  input: { keyId: string; actorUserId: string; now?: Date }
): Promise<AgentKeySummary> {
  const revokedAt = (input.now ?? new Date()).toISOString();

  await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(agentApiKeys).where(eq(agentApiKeys.id, input.keyId)).limit(1);
    if (!existing) {
      throw new RouteError("Agent-Schlüssel wurde nicht gefunden.", 404, "not-found");
    }

    const updated = await tx
      .update(agentApiKeys)
      .set({ revokedAt, revokedByUserId: input.actorUserId })
      .where(and(eq(agentApiKeys.id, input.keyId), isNull(agentApiKeys.revokedAt)))
      .returning({ id: agentApiKeys.id });

    if (updated.length > 0) {
      await tx.insert(platformAuditLog).values(
        auditValues({
          action: "agent-key-revoked",
          actorUserId: input.actorUserId,
          targetUserId: existing.userId,
          targetMembershipId: existing.membershipId,
          agentKeyId: existing.id,
          createdAt: revokedAt
        })
      );
    }
  });

  return loadAgentKeySummary(db, input.keyId);
}

export async function listAgentKeys(db: HegeDb): Promise<AgentKeySummary[]> {
  const rows = await selectAgentKeySummaries(db).orderBy(desc(agentApiKeys.createdAt));
  return rows.map(toAgentKeySummary);
}

async function loadAgentKeySummary(db: HegeDb, keyId: string): Promise<AgentKeySummary> {
  const [row] = await selectAgentKeySummaries(db).where(eq(agentApiKeys.id, keyId)).limit(1);
  if (!row) {
    throw new RouteError("Agent-Schlüssel wurde nicht gefunden.", 404, "not-found");
  }
  return toAgentKeySummary(row);
}

function selectAgentKeySummaries(db: HegeDb) {
  return db
    .select({
      id: agentApiKeys.id,
      label: agentApiKeys.label,
      userId: agentApiKeys.userId,
      userName: users.name,
      membershipId: agentApiKeys.membershipId,
      revierId: memberships.revierId,
      role: memberships.role,
      createdAt: agentApiKeys.createdAt,
      createdByUserId: agentApiKeys.createdByUserId,
      expiresAt: agentApiKeys.expiresAt,
      revokedAt: agentApiKeys.revokedAt,
      lastUsedAt: agentApiKeys.lastUsedAt
    })
    .from(agentApiKeys)
    .innerJoin(users, eq(users.id, agentApiKeys.userId))
    .innerJoin(memberships, eq(memberships.id, agentApiKeys.membershipId))
    .$dynamic();
}

function toAgentKeySummary(row: {
  id: string;
  label: string;
  userId: string;
  userName: string;
  membershipId: string;
  revierId: string;
  role: Role;
  createdAt: string;
  createdByUserId: string;
  expiresAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
}): AgentKeySummary {
  return {
    ...row,
    createdAt: toIsoTimestamp(row.createdAt),
    expiresAt: toIsoTimestamp(row.expiresAt),
    revokedAt: row.revokedAt ? toIsoTimestamp(row.revokedAt) : undefined,
    lastUsedAt: row.lastUsedAt ? toIsoTimestamp(row.lastUsedAt) : undefined
  };
}

function auditValues(entry: {
  action: PlatformAuditAction;
  actorUserId: string;
  targetUserId: string;
  targetMembershipId: string;
  agentKeyId?: string;
  detail?: string;
  createdAt: string;
}) {
  return {
    id: `audit-${randomUUID()}`,
    action: entry.action,
    actorUserId: entry.actorUserId,
    targetUserId: entry.targetUserId,
    targetMembershipId: entry.targetMembershipId,
    agentKeyId: entry.agentKeyId ?? null,
    detail: entry.detail ?? null,
    createdAt: entry.createdAt
  };
}

function assertDatabaseStore() {
  if (getServerEnv().useDemoStore) {
    throw new RouteError("Agent-Schlüssel sind im Demo-Modus nicht verfügbar.", 409, "conflict");
  }
}
