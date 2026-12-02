import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetRequestContext } = vi.hoisted(() => ({ mockGetRequestContext: vi.fn() }));

vi.mock("../../../../../server/auth/context", () => ({
  getRequestContext: mockGetRequestContext
}));

import { DELETE } from "./[keyId]/route";
import { GET, POST } from "./route";

const adminContext = {
  userId: "user-admin",
  membershipId: "member-platform-admin",
  revierId: "revier-attersee",
  role: "platform-admin"
};

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/v1/platform/agent-keys", {
      method: "POST",
      body: JSON.stringify(body)
    })
  );
}

function revoke(keyId: string) {
  return DELETE(new Request(`http://localhost/api/v1/platform/agent-keys/${keyId}`, { method: "DELETE" }), {
    params: Promise.resolve({ keyId })
  });
}

describe("Plattform-API für Agent-Schlüssel", () => {
  beforeEach(() => {
    mockGetRequestContext.mockReset();
  });

  it.each(["revier-admin", "schriftfuehrer", "jaeger", "ausgeher"])(
    "verweigert der Rolle %s Anlegen, Auflisten und Widerrufen",
    async (role) => {
      mockGetRequestContext.mockResolvedValue({ ...adminContext, role });

      expect((await GET()).status).toBe(403);
      expect((await post({ membershipId: "m", label: "x" })).status).toBe(403);
      expect((await revoke("0123456789abcdef")).status).toBe(403);
    }
  );

  it("verweigert Agent-Schlüsseln die Verwaltung, selbst mit Plattform-Admin-Rolle", async () => {
    mockGetRequestContext.mockResolvedValue({ ...adminContext, agent: { keyId: "k", label: "Agent" } });

    expect((await GET()).status).toBe(403);
    expect((await post({ membershipId: "m", label: "x" })).status).toBe(403);
    expect((await revoke("0123456789abcdef")).status).toBe(403);
  });

  it("verweigert die Verwaltung während einer Impersonation", async () => {
    mockGetRequestContext.mockResolvedValue({
      ...adminContext,
      impersonator: { userId: "a", membershipId: "b", revierId: "c", role: "platform-admin", sessionId: "s", startedAt: "t" }
    });

    expect((await GET()).status).toBe(403);
  });

  it("prüft den Request-Body beim Anlegen", async () => {
    mockGetRequestContext.mockResolvedValue(adminContext);

    expect((await post({ label: "x" })).status).toBe(400);
    expect((await post({ membershipId: "m" })).status).toBe(400);
    expect((await post({ membershipId: "m", label: "x", expiresInDays: "90" })).status).toBe(400);
  });

  it("lehnt ohne Anmeldung ab", async () => {
    const { RouteError } = await import("../../../../../server/http/errors");
    mockGetRequestContext.mockRejectedValue(new RouteError("Anmeldung erforderlich.", 401, "unauthenticated"));

    expect((await GET()).status).toBe(401);
  });
});
