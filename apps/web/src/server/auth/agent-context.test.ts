import { describe, expect, it, vi } from "vitest";

import { resolveAgentRequestContext, type AgentContextDeps, type AgentKeyLookup } from "./agent-context";
import { generateAgentKey, hashAgentSecret } from "./agent-keys";
import { createAgentRequestStamp } from "./agent-request-stamp";

const SECRET = "stempel-geheimnis";
const NOW = new Date("2026-12-02T10:00:00.000Z");

function buildLookup(secret: string, overrides: Partial<AgentKeyLookup> = {}): AgentKeyLookup {
  return {
    id: "key",
    secretHash: hashAgentSecret(secret),
    label: "Claude/Codex",
    userId: "agent-user",
    membershipId: "agent-membership",
    revierId: "revier-attersee",
    role: "schriftfuehrer",
    revokedAt: null,
    expiresAt: "2027-03-01T00:00:00.000Z",
    userDisabledAt: null,
    membershipUserId: "agent-user",
    ...overrides
  };
}

async function setup(options: { lookup?: (id: string, secret: string) => AgentKeyLookup | undefined } = {}) {
  const generated = generateAgentKey();
  const recordUse = vi.fn<AgentContextDeps["recordUse"]>().mockResolvedValue(undefined);
  const deps: AgentContextDeps = {
    useDemoStore: false,
    stampSecret: SECRET,
    now: () => NOW,
    loadKey: vi.fn(async (id: string) =>
      options.lookup ? options.lookup(id, generated.secret) : buildLookup(generated.secret, { id })
    ),
    recordUse
  };
  const stamp = await createAgentRequestStamp(
    { method: "DELETE", path: "/api/v1/reviereinrichtungen/einrichtung-1" },
    SECRET
  );

  return { generated, deps, recordUse, headers: new Headers(stamp), stamp };
}

describe("Agent-Kontext aus Bearer-Schlüssel", () => {
  it("liefert Konto, Mitgliedschaft und Rolle des Agent-Kontos und protokolliert die Anfrage", async () => {
    const { generated, deps, recordUse, headers, stamp } = await setup();

    const context = await resolveAgentRequestContext(generated.token, headers, deps);

    expect(context).toEqual({
      userId: "agent-user",
      membershipId: "agent-membership",
      revierId: "revier-attersee",
      role: "schriftfuehrer",
      agent: { keyId: generated.id, label: "Claude/Codex" }
    });
    expect(recordUse).toHaveBeenCalledWith({
      keyId: generated.id,
      userId: "agent-user",
      membershipId: "agent-membership",
      requestId: stamp["x-hege-agent-request-id"],
      method: "DELETE",
      path: "/api/v1/reviereinrichtungen/einrichtung-1",
      at: NOW.toISOString()
    });
  });

  it("lehnt ein falsches Geheimnis ab und protokolliert nichts", async () => {
    const { generated, deps, recordUse, headers } = await setup();

    await expect(
      resolveAgentRequestContext(`hege_agent_${generated.id}_${"x".repeat(43)}`, headers, deps)
    ).rejects.toMatchObject({ status: 401 });
    expect(recordUse).not.toHaveBeenCalled();
  });

  it("lehnt einen unbekannten Schlüssel ab", async () => {
    const { generated, deps, headers } = await setup({ lookup: () => undefined });

    await expect(resolveAgentRequestContext(generated.token, headers, deps)).rejects.toMatchObject({ status: 401 });
  });

  it("lehnt einen widerrufenen Schlüssel sofort ab", async () => {
    const { generated, deps, recordUse, headers } = await setup({
      lookup: (id, secret) => buildLookup(secret, { id, revokedAt: "2026-12-02T09:00:00.000Z" })
    });

    await expect(resolveAgentRequestContext(generated.token, headers, deps)).rejects.toMatchObject({
      status: 401,
      message: expect.stringMatching(/widerrufen/)
    });
    expect(recordUse).not.toHaveBeenCalled();
  });

  it("lehnt Anfragen ohne gültigen Middleware-Stempel ab", async () => {
    const { generated, deps, recordUse } = await setup();

    await expect(resolveAgentRequestContext(generated.token, new Headers(), deps)).rejects.toMatchObject({
      status: 401
    });
    expect(recordUse).not.toHaveBeenCalled();
  });

  it("lehnt ab, wenn die Agent-Mitgliedschaft inzwischen Plattform-Admin ist", async () => {
    const { generated, deps, recordUse, headers } = await setup({
      lookup: (id, secret) => buildLookup(secret, { id, role: "platform-admin" })
    });

    await expect(resolveAgentRequestContext(generated.token, headers, deps)).rejects.toMatchObject({ status: 403 });
    expect(recordUse).not.toHaveBeenCalled();
  });

  it("lehnt Agent-Schlüssel im Demo-Modus ab", async () => {
    const { generated, deps, headers } = await setup();

    await expect(
      resolveAgentRequestContext(generated.token, headers, { ...deps, useDemoStore: true })
    ).rejects.toMatchObject({ status: 401 });
  });
});
