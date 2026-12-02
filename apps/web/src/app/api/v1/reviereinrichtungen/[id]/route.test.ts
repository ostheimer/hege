import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDeleteReviereinrichtung, mockGetRequestContext } = vi.hoisted(() => ({
  mockDeleteReviereinrichtung: vi.fn(),
  mockGetRequestContext: vi.fn()
}));

vi.mock("../../../../../server/auth/context", () => ({
  getRequestContext: mockGetRequestContext
}));

vi.mock("../../../../../server/modules/reviereinrichtungen/service", () => ({
  deleteReviereinrichtung: mockDeleteReviereinrichtung
}));

import { DELETE } from "./route";

function callDelete(id: string) {
  return DELETE(new Request(`http://localhost/api/v1/reviereinrichtungen/${id}`, { method: "DELETE" }), {
    params: Promise.resolve({ id })
  });
}

describe("DELETE /api/v1/reviereinrichtungen/:id", () => {
  beforeEach(() => {
    mockDeleteReviereinrichtung.mockReset();
    mockGetRequestContext.mockReset();
    mockGetRequestContext.mockResolvedValue({
      membershipId: "member-admin",
      revierId: "revier-attersee",
      role: "revier-admin"
    });
  });

  it("löscht eine Einrichtung im aktiven Revier", async () => {
    mockDeleteReviereinrichtung.mockResolvedValue({
      deleted: true,
      id: "einrichtung-1",
      deletedPhotoObjectKeys: []
    });

    const response = await callDelete("einrichtung-1");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: true, id: "einrichtung-1", deletedPhotoObjectKeys: [] });
    expect(mockDeleteReviereinrichtung).toHaveBeenCalledWith({
      einrichtungId: "einrichtung-1",
      revierId: "revier-attersee"
    });
  });

  it.each(["jaeger", "ausgeher"])("verweigert das Löschen für die Rolle %s", async (role) => {
    mockGetRequestContext.mockResolvedValueOnce({
      membershipId: "member-feld",
      revierId: "revier-attersee",
      role
    });

    const response = await callDelete("einrichtung-1");

    expect(response.status).toBe(403);
    expect(mockDeleteReviereinrichtung).not.toHaveBeenCalled();
  });

  it("gibt Konflikte bei zugeordneten Einträgen weiter", async () => {
    mockDeleteReviereinrichtung.mockRejectedValue(
      Object.assign(new Error("Einrichtung hat zugeordnete Notizen oder Arbeiten."), { status: 409 })
    );

    expect((await callDelete("einrichtung-1")).status).toBe(409);
  });

  it("meldet fehlende Einrichtungen als nicht gefunden", async () => {
    mockDeleteReviereinrichtung.mockRejectedValue(
      Object.assign(new Error("Reviereinrichtung wurde nicht gefunden."), { status: 404 })
    );

    expect((await callDelete("einrichtung-404")).status).toBe(404);
  });
});
