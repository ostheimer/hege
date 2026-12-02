/**
 * Verwaltung von Agent-Konten und Agent-Schlüsseln (siehe docs/agent-zugang.md).
 *
 *   pnpm --filter @hege/web agent-key list
 *   pnpm --filter @hege/web agent-key create-account --actor-email E --name N --revier R --role schriftfuehrer
 *   pnpm --filter @hege/web agent-key create-key --actor-email E --membership M --label L [--days 90] --out DATEI
 *   pnpm --filter @hege/web agent-key revoke --actor-email E --key ID
 *
 * Ziel ist `DATABASE_URL_UNPOOLED` bzw. `DATABASE_URL`. Jede andere Datenbank als die lokale
 * verlangt `--target <Hostname>` als ausdrückliche Bestätigung. Das Geheimnis eines neuen
 * Schlüssels wird nie ausgegeben, sondern nur in die Datei `--out` (Rechte 600) geschrieben.
 */
import type { Role } from "@hege/domain";
import { eq } from "drizzle-orm";
import { closeSync, openSync, unlinkSync, writeSync } from "node:fs";
import { parseArgs } from "node:util";

import { createDb } from "../src/server/db/client";
import { assertLocalDatabaseTarget } from "../src/server/db/local-target";
import { users } from "../src/server/db/schema";
import { getServerEnv } from "../src/server/env";
import { loadCliEnv } from "../src/server/env/load-cli-env";
import {
  createAgentAccount,
  issueAgentKey,
  listAgentKeys,
  revokeAgentKey
} from "../src/server/modules/agent-keys/service";

loadCliEnv();

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    "actor-email": { type: "string" },
    name: { type: "string" },
    revier: { type: "string" },
    role: { type: "string" },
    membership: { type: "string" },
    label: { type: "string" },
    days: { type: "string" },
    key: { type: "string" },
    out: { type: "string" },
    target: { type: "string" }
  }
});

async function main() {
  const databaseUrl = getServerEnv().migrationDatabaseUrl;
  assertTarget(databaseUrl, values.target);
  const db = createDb(databaseUrl);
  const command = positionals[0];

  switch (command) {
    case "list": {
      const keys = await listAgentKeys(db);
      console.log(JSON.stringify(keys, null, 2));
      return;
    }
    case "create-account": {
      const actorUserId = await resolveActor(db, values["actor-email"]);
      const result = await createAgentAccount(db, {
        actorUserId,
        name: required(values.name, "--name"),
        revierId: required(values.revier, "--revier"),
        role: required(values.role, "--role") as Role
      });
      console.log(JSON.stringify(result, null, 2));
      return;
    }
    case "create-key": {
      const out = required(values.out, "--out");
      const actorUserId = await resolveActor(db, values["actor-email"]);
      // Datei zuerst exklusiv anlegen: kein Schlüssel ohne Ablageort, keine überschriebene Datei.
      const fd = openSync(out, "wx", 0o600);
      try {
        const result = await issueAgentKey(db, {
          actorUserId,
          membershipId: required(values.membership, "--membership"),
          label: required(values.label, "--label"),
          expiresInDays: values.days ? Number(values.days) : undefined
        });
        writeSync(fd, `HEGE_AGENT_KEY=${result.secret}\n`);
        closeSync(fd);
        console.log(JSON.stringify({ key: result.key, secretWrittenTo: out }, null, 2));
      } catch (error) {
        closeSync(fd);
        unlinkSync(out);
        throw error;
      }
      return;
    }
    case "revoke": {
      const actorUserId = await resolveActor(db, values["actor-email"]);
      const key = await revokeAgentKey(db, { actorUserId, keyId: required(values.key, "--key") });
      console.log(JSON.stringify(key, null, 2));
      return;
    }
    default:
      throw new Error("Befehl fehlt: list | create-account | create-key | revoke");
  }
}

function assertTarget(databaseUrl: string, target: string | undefined) {
  try {
    assertLocalDatabaseTarget(databaseUrl, { allowE2e: true });
    return;
  } catch {
    const host = new URL(databaseUrl).hostname;
    if (target !== host) {
      throw new Error(`Nicht-lokale Datenbank: zur Bestätigung --target ${host} angeben.`);
    }
  }
}

async function resolveActor(db: ReturnType<typeof createDb>, email: string | undefined) {
  const normalized = required(email, "--actor-email").trim().toLowerCase();
  const [actor] = await db.select({ id: users.id }).from(users).where(eq(users.email, normalized)).limit(1);
  if (!actor) {
    throw new Error("Für --actor-email gibt es kein Benutzerkonto.");
  }
  return actor.id;
}

function required(value: string | undefined, flag: string) {
  if (!value?.trim()) {
    throw new Error(`${flag} ist erforderlich.`);
  }
  return value.trim();
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
