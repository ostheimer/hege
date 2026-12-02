import { describe, expect, it } from "vitest";

import {
  AGENT_KEY_MAX_DAYS,
  assertAgentKeyUsable,
  generateAgentKey,
  hashAgentSecret,
  isAgentKeyToken,
  parseAgentKey,
  resolveAgentKeyExpiry,
  verifyAgentSecret
} from "./agent-keys";

describe("Agent-Schlüssel", () => {
  it("erzeugt einen Schlüssel mit erkennbarem Präfix, der sich wieder zerlegen lässt", () => {
    const generated = generateAgentKey();

    expect(generated.token.startsWith("hege_agent_")).toBe(true);
    expect(isAgentKeyToken(generated.token)).toBe(true);
    expect(parseAgentKey(generated.token)).toEqual({ id: generated.id, secret: generated.secret });
    expect(generated.secret.length).toBeGreaterThanOrEqual(43);
  });

  it("erzeugt bei jedem Aufruf eine neue Kennung und ein neues Geheimnis", () => {
    const first = generateAgentKey();
    const second = generateAgentKey();

    expect(first.id).not.toBe(second.id);
    expect(first.secret).not.toBe(second.secret);
  });

  it("speichert nur einen Hash, der das Geheimnis nicht enthält", () => {
    const { secret } = generateAgentKey();
    const hash = hashAgentSecret(secret);

    expect(hash).not.toContain(secret);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(verifyAgentSecret(secret, hash)).toBe(true);
    expect(verifyAgentSecret(`${secret}x`, hash)).toBe(false);
    expect(verifyAgentSecret(secret, "kaputt")).toBe(false);
  });

  it.each([
    "",
    "hege_agent_",
    "hege_agent_zu-kurz_geheim",
    "hege_agent_0123456789abcdef",
    "hege_agent_0123456789abcdef_",
    "hege_agent_0123456789ABCDEF_geheimnisgeheimnisgeheimnisgeheimnisgeheimnis",
    "eyJhbGciOi.signatur"
  ])("lehnt ungültige Schlüssel ab: %s", (token) => {
    expect(parseAgentKey(token)).toBeUndefined();
  });

  it("erkennt normale Sitzungs-Tokens nicht als Agent-Schlüssel", () => {
    expect(isAgentKeyToken("eyJraW5kIjoiYWNjZXNzIn0.c2lnbmF0dXI")).toBe(false);
  });

  it("begrenzt die Gültigkeit auf 1 bis 365 Tage, Standard 90", () => {
    const now = new Date("2026-12-02T10:00:00.000Z");

    expect(resolveAgentKeyExpiry(undefined, now)).toBe("2027-03-02T10:00:00.000Z");
    expect(resolveAgentKeyExpiry(1, now)).toBe("2026-12-03T10:00:00.000Z");
    expect(() => resolveAgentKeyExpiry(0, now)).toThrow();
    expect(() => resolveAgentKeyExpiry(AGENT_KEY_MAX_DAYS + 1, now)).toThrow();
    expect(() => resolveAgentKeyExpiry(1.5, now)).toThrow();
  });

  describe("Nutzbarkeit", () => {
    const now = new Date("2026-12-02T10:00:00.000Z");
    const usable = {
      revokedAt: null,
      expiresAt: "2026-12-31T00:00:00.000Z",
      userDisabledAt: null,
      membershipUserId: "agent-user",
      userId: "agent-user",
      role: "schriftfuehrer" as const
    };

    it("akzeptiert einen gültigen Schlüssel", () => {
      expect(() => assertAgentKeyUsable(usable, now)).not.toThrow();
    });

    it("lehnt einen widerrufenen Schlüssel sofort ab", () => {
      expect(() => assertAgentKeyUsable({ ...usable, revokedAt: "2026-12-02T09:59:59.000Z" }, now)).toThrow(
        /widerrufen/
      );
    });

    it("lehnt einen abgelaufenen Schlüssel ab", () => {
      expect(() => assertAgentKeyUsable({ ...usable, expiresAt: "2026-12-02T10:00:00.000Z" }, now)).toThrow(
        /abgelaufen/
      );
    });

    it("lehnt ab, wenn das Agent-Konto deaktiviert ist", () => {
      expect(() => assertAgentKeyUsable({ ...usable, userDisabledAt: "2026-12-01T00:00:00.000Z" }, now)).toThrow();
    });

    it.each(["revier-admin", "platform-admin"] as const)(
      "sperrt den Schlüssel, wenn die Rolle nachträglich auf %s erhöht wurde",
      (role) => {
        expect(() => assertAgentKeyUsable({ ...usable, role }, now)).toThrow(/nicht zulässig/);
      }
    );

    it("lehnt ab, wenn die Mitgliedschaft nicht zum Agent-Konto gehört", () => {
      expect(() => assertAgentKeyUsable({ ...usable, membershipUserId: "mensch" }, now)).toThrow();
    });
  });
});
