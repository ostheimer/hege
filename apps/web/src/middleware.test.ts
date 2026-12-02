import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { readAgentRequestStamp } from "./server/auth/agent-request-stamp";
import { middleware } from "./middleware";

const SECRET = "middleware-geheimnis";

function forwardedHeaders(response: Response) {
  const result = new Headers();
  const names = response.headers.get("x-middleware-override-headers")?.split(",") ?? [];
  for (const name of names) {
    const value = response.headers.get(`x-middleware-request-${name}`);
    if (value !== null) result.set(name, value);
  }
  return result;
}

describe("Middleware für Agent-Anfragen", () => {
  beforeEach(() => {
    process.env.AUTH_TOKEN_SECRET = SECRET;
  });

  afterEach(() => {
    delete process.env.AUTH_TOKEN_SECRET;
  });

  it("stempelt Agent-Anfragen mit Methode und Pfad ohne Query", async () => {
    const request = new NextRequest("https://hege.app/api/v1/reviereinrichtungen?geheim=1", {
      method: "GET",
      headers: { authorization: "Bearer hege_agent_0123456789abcdef_abc" }
    });

    const response = await middleware(request);
    const stamp = await readAgentRequestStamp(forwardedHeaders(response), SECRET);

    expect(stamp).toMatchObject({ method: "GET", path: "/api/v1/reviereinrichtungen" });
  });

  it("entfernt von außen mitgeschickte Stempel", async () => {
    const request = new NextRequest("https://hege.app/api/v1/me", {
      headers: {
        authorization: "Bearer normales.token",
        "x-hege-agent-request-id": "gefaelscht",
        "x-hege-agent-signature": "gefaelscht"
      }
    });

    const response = await middleware(request);
    const headers = forwardedHeaders(response);

    expect(headers.get("x-hege-agent-request-id")).toBeNull();
    expect(headers.get("x-hege-agent-signature")).toBeNull();
    expect(headers.get("authorization")).toBe("Bearer normales.token");
  });
});
