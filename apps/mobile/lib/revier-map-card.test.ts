import { describe, expect, it } from "vitest";

import { describeRevierMapCard, type RevierMapCardInput } from "./revier-map-card.helpers";

const base: RevierMapCardInput = {
  loaded: true,
  hasBoundary: true,
  facilityCount: 3,
  mapFailed: false,
  facilitiesFailed: false,
  mapSupported: true
};

describe("describeRevierMapCard", () => {
  it("zeigt während des Ladens nur den Ladehinweis", () => {
    const view = describeRevierMapCard({ ...base, loaded: false, hasBoundary: false, facilityCount: 0 });
    expect(view).toMatchObject({ showMap: false, placeholder: "Revierkarte wird geladen …", facilityLine: null, canRetry: false, canExpand: false });
  });

  it("zeigt Grenze und Einrichtungen ohne Warnhinweis", () => {
    const view = describeRevierMapCard(base);
    expect(view).toMatchObject({ showMap: true, placeholder: null, notices: [], canRetry: false, canExpand: true });
    expect(view.facilityLine).toBe("3 Einrichtungen · Punkt antippen für Details, Zahl antippen zum Hineinzoomen.");
  });

  it("verwendet für eine einzelne Einrichtung die Einzahl", () => {
    expect(describeRevierMapCard({ ...base, facilityCount: 1 }).facilityLine).toBe("1 Einrichtung · Punkt antippen für Details, Zahl antippen zum Hineinzoomen.");
  });

  it("erklärt fehlende Grenze, wenn nur Einrichtungen vorhanden sind", () => {
    const view = describeRevierMapCard({ ...base, hasBoundary: false });
    expect(view.showMap).toBe(true);
    expect(view.notices).toEqual(["Noch keine Reviergrenze hinterlegt. Die Karte zeigt nur die Einrichtungen."]);
    expect(view.canRetry).toBe(false);
  });

  it("meldet eine fehlgeschlagene Grenze trotz sichtbarer Einrichtungen und bietet Wiederholen an", () => {
    const view = describeRevierMapCard({ ...base, hasBoundary: false, mapFailed: true });
    expect(view.showMap).toBe(true);
    expect(view.notices).toEqual(["Reviergrenze konnte nicht geladen werden. Die Karte zeigt nur die Einrichtungen."]);
    expect(view.canRetry).toBe(true);
  });

  it("zeigt bei fehlgeschlagenen Einrichtungen keine irreführende Anzahl", () => {
    const view = describeRevierMapCard({ ...base, facilityCount: 0, facilitiesFailed: true });
    expect(view.facilityLine).toBeNull();
    expect(view.notices).toEqual(["Einrichtungen konnten nicht geladen werden. Die Reviergrenze bleibt sichtbar."]);
    expect(view.canRetry).toBe(true);
  });

  it("zeigt bei komplettem Ladefehler einen Fehler mit Wiederholen statt der Karte", () => {
    const view = describeRevierMapCard({ ...base, hasBoundary: false, facilityCount: 0, mapFailed: true, facilitiesFailed: true });
    expect(view).toMatchObject({ showMap: false, placeholder: "Revierkarte konnte nicht geladen werden.", notices: [], facilityLine: null, canRetry: true, canExpand: false });
  });

  it("meldet fehlende Kartendaten ohne Fehler", () => {
    const view = describeRevierMapCard({ ...base, hasBoundary: false, facilityCount: 0 });
    expect(view).toMatchObject({ showMap: false, placeholder: "Noch keine Reviergrenze und keine Einrichtungen hinterlegt.", facilityLine: null, canRetry: false, canExpand: false });
  });

  it("meldet ein Gerät ohne Kartendarstellung", () => {
    const view = describeRevierMapCard({ ...base, mapSupported: false });
    expect(view).toMatchObject({ showMap: false, placeholder: "Die Kartenansicht ist auf diesem Gerät nicht verfügbar.", canExpand: false });
  });
});
