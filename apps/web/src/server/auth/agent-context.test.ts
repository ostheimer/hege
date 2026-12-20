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

describe("Protokollierte Kartenvertretung", () => {
  async function delegate(granted = true) {
    const { generated, deps, recordUse } = await setup({
      lookup: (id, secret) => ({ ...buildLookup(secret, { id }), mapDelegation: granted })
    });
    const target = { userId: "human", membershipId: "target", revierId: "revier-attersee",
      role: "revier-admin" as const, disabledAt: null, isAgent: false };
    const loadTarget = vi.fn(async () => target);
    async function run(path = "/api/v1/revier-map", method = "PUT") {
      const headers = new Headers(await createAgentRequestStamp({ method, path }, SECRET));
      headers.set("x-hege-map-membership", target.membershipId);
      return resolveAgentRequestContext(generated.token, headers, { ...deps, loadTarget });
    }
    return { run, recordUse, loadTarget, target };
  }

  it("verwendet die Zielrechte und protokolliert beide Identitäten", async () => {
    const { run, recordUse } = await delegate();
    expect(await run()).toMatchObject({ userId: "human", membershipId: "target", role: "revier-admin",
      agent: { actorUserId: "agent-user" } });
    expect(recordUse).toHaveBeenCalledWith(expect.objectContaining({ userId: "agent-user",
      targetUserId: "human", targetMembershipId: "target" }));
  });

  it("verweigert Vertretung ohne ausdrückliche Freigabe am Schlüssel", async () => {
    const { run, loadTarget } = await delegate(false);
    await expect(run()).rejects.toMatchObject({ status: 403 });
    expect(loadTarget).not.toHaveBeenCalled();
  });

  it.each(["/api/v1/auth/impersonation", "/api/v1/platform/users", "/api/v1/me", "/api/v1/members"])(
    "erlaubt keine Vertretung für %s", async path => {
      const { run } = await delegate();
      await expect(run(path)).rejects.toMatchObject({ status: 403 });
    });

  it.each([{ revierId: "fremd" }, { disabledAt: "2026-01-01" }, { isAgent: true }, { membershipId: "andere" }])(
    "weist unzulässige Ziele zurück: %o", async change => {
      const { run, target, loadTarget } = await delegate();
      loadTarget.mockResolvedValue({ ...target, ...change } as typeof target);
      await expect(run()).rejects.toMatchObject({ status: 403 });
    });

  it("wendet auch die niedrigere Zielrolle an und bricht bei Protokollfehler ab", async () => {
    const { run, target, loadTarget, recordUse } = await delegate();
    loadTarget.mockResolvedValue({ ...target, role: "ausgeher" } as unknown as typeof target);
    expect((await run("/api/v1/revier-map", "GET")).role).toBe("ausgeher");
    recordUse.mockRejectedValue(new Error("Audit"));
    await expect(run()).rejects.toThrow("Audit");
  });
});

describe("Fachvertretung pro Anfrage", () => {
  async function prepare(scope: string | null = "revier-attersee") {
    const { generated, deps, recordUse } = await setup({
      lookup: (id, secret) => ({ ...buildLookup(secret, { id }), delegationRevierId: scope })
    });
    const target = { userId: "human", membershipId: "member", revierId: "revier-attersee",
      role: "ausgeher" as const, disabledAt: null, isAgent: false };
    const loadTarget = vi.fn(async () => target);
    async function run(path = "aufgaben", active = true, mixed = false) {
      const headers = new Headers(await createAgentRequestStamp({ method: "GET", path: "/api/v1/" + path }, SECRET));
      if (active) headers.set("x-hege-revier-membership", target.membershipId);
      if (mixed) headers.set("x-hege-map-membership", target.membershipId);
      return resolveAgentRequestContext(generated.token, headers, { ...deps, loadTarget });
    }
    return { run, recordUse, loadTarget, target };
  }

  it("wechselt für genau einen Aufruf und kehrt zum Agent-Profil zurück", async () => {
    const { run, recordUse } = await prepare();
    expect(await run()).toMatchObject({ role: "ausgeher", userId: "human", agent: { actorUserId: "agent-user" } });
    expect(recordUse).toHaveBeenCalledWith(expect.objectContaining({ targetMembershipId: "member", userId: "agent-user" }));
    expect(await run("me", false)).toMatchObject({ userId: "agent-user", role: "schriftfuehrer" });
  });

  it.each(["platform/users", "auth/change-pin", "memberships/invitations", "public/register",
    "reviere/active/setup", "revier-map", "dashboard-other", "unbekannt"])("sperrt %s", async path => {
    await expect((await prepare()).run(path)).rejects.toMatchObject({ status: 403 });
  });

  it.each([null, "anderes-revier"])("prüft die Revierbindung %s", async scope => {
    await expect((await prepare(scope)).run()).rejects.toMatchObject({ status: 403 });
  });

  it("verweigert gemischte Vertretungen und gesperrte Ziele", async () => {
    const { run, target, loadTarget } = await prepare();
    await expect(run("dashboard", true, true)).rejects.toMatchObject({ status: 403 });
    loadTarget.mockResolvedValue({ ...target, isAgent: true });
    await expect(run("ansitze/live")).rejects.toMatchObject({ status: 403 });
  });
});
