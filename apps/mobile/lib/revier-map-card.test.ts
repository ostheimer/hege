import { describe, expect, it } from "vitest";

import { describeRevierMapCard, fitMapRegion, mapViewport, zoomMapRegion, type RevierMapCardInput } from "./revier-map-card.helpers";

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

describe("Kartenausschnitt", () => {
  const bounds = { latitude: 48, longitude: 16, latitudeDelta: 0.1, longitudeDelta: 0.11 };

  it.each([[338, 260], [402, 732], [760, 320]])(
    "zeigt die gesamte gepolsterte Grenze bei %i × %i ohne Verzerrung",
    (width, height) => {
      const region = fitMapRegion(bounds, { width, height });
      expect(region.latitude).toBe(bounds.latitude);
      expect(region.longitude).toBe(bounds.longitude);
      expect(region.latitudeDelta).toBeGreaterThanOrEqual(bounds.latitudeDelta);
      expect(region.longitudeDelta).toBeGreaterThanOrEqual(bounds.longitudeDelta);
      expect(region.longitudeDelta * Math.cos(48 * Math.PI / 180) / region.latitudeDelta)
        .toBeCloseTo(width / height, 5);
      expect(Math.min(region.latitudeDelta / bounds.latitudeDelta, region.longitudeDelta / bounds.longitudeDelta))
        .toBeCloseTo(1);
    }
  );

  it("verwendet bis zum Layout den ursprünglichen Ausschnitt", () => {
    expect(fitMapRegion(bounds, null)).toEqual(bounds);
    expect(fitMapRegion(bounds, { width: 0, height: 100 })).toEqual(bounds);
  });

  it("behält die Karteninstanz beim Einblenden der Ortswarnung und passt nur die Übersicht an", () => {
    const full = mapViewport(bounds, { width: 402, height: 732 });
    const withNotice = mapViewport(bounds, { width: 402, height: 706 });
    expect(withNotice.region).not.toEqual(full.region);
    expect(withNotice.regionKey).toBe(full.regionKey);
    const changed = mapViewport({ ...bounds, latitude: 47 }, { width: 402, height: 706 });
    expect(changed.regionKey).not.toBe(full.regionKey);
  });

  it("zoomt um den verschobenen Mittelpunkt und lässt die Übersicht intakt", () => {
    const moved = { ...bounds, latitude: 48.01 };
    const close = zoomMapRegion(moved, 0.5);
    expect(close).toEqual({ ...moved, latitudeDelta: 0.05, longitudeDelta: 0.055 });
    expect(zoomMapRegion(close, 2)).toEqual(moved);
    expect(bounds.latitude).toBe(48);
  });
});
