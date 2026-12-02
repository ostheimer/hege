import { expect, test, type Page } from "@playwright/test";
import type { ReviereinrichtungListItem } from "@hege/domain";

import { loginViaApi } from "./support/auth";
import { resetE2eDatabase } from "./support/reset-db";

test.describe("Reviereinrichtung gezielt bereinigen", () => {
  test.beforeEach(async ({ page }) => {
    await resetE2eDatabase();
    await loginViaApi(page, "revier-admin");
  });

  test("nur Verwalter löschen genau eine Einrichtung, andere bleiben erhalten", async ({ page }) => {
    const target = await createFacility(page, "Test Hochstand Bereinigung");
    const other = await createFacility(page, "Test Hochstand bleibt");

    await switchSession(page, "jaeger");
    expect((await page.request.delete(`/api/v1/reviereinrichtungen/${target.id}`)).status()).toBe(403);

    await switchSession(page, "revier-admin");
    const response = await page.request.delete(`/api/v1/reviereinrichtungen/${target.id}`);
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ deleted: true, id: target.id, deletedPhotoObjectKeys: [] });

    const ids = (await listFacilities(page)).map((entry) => entry.id);
    expect(ids).not.toContain(target.id);
    expect(ids).toContain(other.id);

    expect((await page.request.delete(`/api/v1/reviereinrichtungen/${target.id}`)).status()).toBe(404);
  });

  test("Einrichtungen mit zugeordneter Notiz werden nicht gelöscht", async ({ page }) => {
    const facility = await createFacility(page, "Test Hochstand mit Notiz");
    const note = await page.request.post("/api/v1/reviermeldungen", {
      data: {
        title: "Testnotiz",
        description: "Testnotiz zur Bereinigung.",
        category: "reviereinrichtung",
        relatedType: "reviereinrichtung",
        relatedId: facility.id
      }
    });
    expect(note.status()).toBe(201);

    expect((await page.request.delete(`/api/v1/reviereinrichtungen/${facility.id}`)).status()).toBe(409);
    expect((await listFacilities(page)).map((entry) => entry.id)).toContain(facility.id);
  });

  test("Verwalter löschen über das Backoffice, Jäger sehen keinen Löschknopf", async ({ page }) => {
    const facility = await createFacility(page, "Test Hochstand Oberfläche");

    await switchSession(page, "jaeger");
    await page.goto("/app/reviereinrichtungen");
    await expect(page.getByRole("heading", { name: facility.name })).toBeVisible();
    await expect(page.getByRole("button", { name: "Einrichtung löschen" })).toHaveCount(0);

    await switchSession(page, "revier-admin");
    await page.goto("/app/reviereinrichtungen");
    const card = page.locator("article", { has: page.getByRole("heading", { name: facility.name }) });
    page.once("dialog", (dialog) => {
      expect(dialog.message()).toContain(facility.name);
      void dialog.accept();
    });
    await card.getByRole("button", { name: "Einrichtung löschen" }).click();

    await expect(page.getByText(`„${facility.name}" wurde gelöscht.`)).toBeVisible();
    await expect(page.getByRole("heading", { name: facility.name })).toHaveCount(0);
    expect((await listFacilities(page)).map((entry) => entry.id)).not.toContain(facility.id);
  });
});

async function createFacility(page: Page, name: string): Promise<ReviereinrichtungListItem> {
  const response = await page.request.post("/api/v1/reviereinrichtungen", {
    data: {
      name,
      type: "hochstand",
      status: "gut",
      location: { lat: 48.33597, lng: 16.732315, source: "manual" }
    }
  });
  expect(response.status()).toBe(201);
  return response.json();
}

async function listFacilities(page: Page): Promise<ReviereinrichtungListItem[]> {
  const response = await page.request.get("/api/v1/reviereinrichtungen");
  expect(response.status()).toBe(200);
  return response.json();
}

async function switchSession(page: Page, role: "revier-admin" | "jaeger") {
  const response = await page.request.post("/api/v1/auth/logout", { maxRedirects: 0 });
  expect(response.status()).toBe(303);
  await page.context().clearCookies();
  await loginViaApi(page, role);
}
