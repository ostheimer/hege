import { describe, expect, it } from "vitest";

import {
  AGENT_STAMP_HEADERS,
  createAgentRequestStamp,
  readAgentRequestStamp
} from "./agent-request-stamp";

const SECRET = "test-geheimnis";

function toHeaders(values: Record<string, string>) {
  return new Headers(values);
}

describe("Agent-Anfragestempel", () => {
  it("bestätigt Methode und Pfad, die die Middleware gestempelt hat", async () => {
    const stamp = await createAgentRequestStamp({ method: "DELETE", path: "/api/v1/reviereinrichtungen/x" }, SECRET);
    const result = await readAgentRequestStamp(toHeaders(stamp), SECRET);

    expect(result).toEqual({
      requestId: stamp[AGENT_STAMP_HEADERS.requestId],
      method: "DELETE",
      path: "/api/v1/reviereinrichtungen/x"
    });
  });

  it("lehnt fehlende Stempel ab", async () => {
    expect(await readAgentRequestStamp(toHeaders({}), SECRET)).toBeUndefined();
  });

  it("lehnt einen manipulierten Pfad ab", async () => {
    const stamp = await createAgentRequestStamp({ method: "GET", path: "/api/v1/reviereinrichtungen" }, SECRET);
    const forged = { ...stamp, [AGENT_STAMP_HEADERS.path]: "/api/v1/anderes" };

    expect(await readAgentRequestStamp(toHeaders(forged), SECRET)).toBeUndefined();
  });

  it("lehnt einen mit fremdem Geheimnis erzeugten Stempel ab", async () => {
    const stamp = await createAgentRequestStamp({ method: "GET", path: "/api/v1/me" }, "fremd");

    expect(await readAgentRequestStamp(toHeaders(stamp), SECRET)).toBeUndefined();
  });

  it("erzeugt pro Anfrage eine eigene Kennung", async () => {
    const first = await createAgentRequestStamp({ method: "GET", path: "/api/v1/me" }, SECRET);
    const second = await createAgentRequestStamp({ method: "GET", path: "/api/v1/me" }, SECRET);

    expect(first[AGENT_STAMP_HEADERS.requestId]).not.toBe(second[AGENT_STAMP_HEADERS.requestId]);
  });
});
