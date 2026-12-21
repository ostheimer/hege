import type { MapRegion } from "./facility-marker-layout";

export interface RevierMapCardInput {
  loaded: boolean;
  hasBoundary: boolean;
  facilityCount: number;
  mapFailed: boolean;
  facilitiesFailed: boolean;
  mapSupported: boolean;
}

export interface RevierMapCardView {
  showMap: boolean;
  placeholder: string | null;
  notices: string[];
  facilityLine: string | null;
  canRetry: boolean;
  canExpand: boolean;
}

/** Leitet Karte, Hinweise und Aktionen der Revierkarten-Karte aus dem Ladezustand ab. */
export function describeRevierMapCard(input: RevierMapCardInput): RevierMapCardView {
  const { loaded, hasBoundary, facilityCount, mapFailed, facilitiesFailed, mapSupported } = input;
  if (!loaded) {
    return { showMap: false, placeholder: "Revierkarte wird geladen …", notices: [], facilityLine: null, canRetry: false, canExpand: false };
  }
  const canRetry = mapFailed || facilitiesFailed;
  const facilityLine = facilitiesFailed
    ? null
    : facilityCount > 0
      ? `${facilityCount} ${facilityCount === 1 ? "Einrichtung" : "Einrichtungen"} · Punkt antippen für Details, Zahl antippen zum Hineinzoomen.`
      : null;
  const hasContent = hasBoundary || facilityCount > 0;

  if (!hasContent) {
    if (mapFailed) {
      return { showMap: false, placeholder: "Revierkarte konnte nicht geladen werden.", notices: [], facilityLine: null, canRetry, canExpand: false };
    }
    return {
      showMap: false,
      placeholder: facilitiesFailed ? "Noch keine Reviergrenze hinterlegt." : "Noch keine Reviergrenze und keine Einrichtungen hinterlegt.",
      notices: facilitiesFailed ? ["Einrichtungen konnten nicht geladen werden."] : [],
      facilityLine: null,
      canRetry,
      canExpand: false
    };
  }

  const notices: string[] = [];
  if (mapFailed) notices.push("Reviergrenze konnte nicht geladen werden. Die Karte zeigt nur die Einrichtungen.");
  else if (!hasBoundary) notices.push("Noch keine Reviergrenze hinterlegt. Die Karte zeigt nur die Einrichtungen.");
  if (facilitiesFailed) notices.push("Einrichtungen konnten nicht geladen werden. Die Reviergrenze bleibt sichtbar.");

  if (!mapSupported) {
    return { showMap: false, placeholder: "Die Kartenansicht ist auf diesem Gerät nicht verfügbar.", notices, facilityLine, canRetry, canExpand: false };
  }
  return { showMap: true, placeholder: null, notices, facilityLine, canRetry, canExpand: true };
}

/** Passt die bereits gepolsterte Region an die Kartenfläche an. Ein Längengrad
 * ist in unseren Breiten kürzer als ein Breitengrad. Nur die kürzere Seite wächst. */
export function fitMapRegion(bounds: MapRegion, size: { width: number; height: number } | null): MapRegion {
  if (!size || size.width <= 0 || size.height <= 0) return bounds;
  const longitudeScale = Math.cos(bounds.latitude * Math.PI / 180);
  const ratio = size.width / size.height / longitudeScale;
  return {
    ...bounds,
    latitudeDelta: Math.max(bounds.latitudeDelta, bounds.longitudeDelta / ratio),
    longitudeDelta: Math.max(bounds.longitudeDelta, bounds.latitudeDelta * ratio)
  };
}

export function zoomMapRegion(current: MapRegion, factor: 0.5 | 2): MapRegion {
  return {
    ...current,
    latitudeDelta: Math.min(180, current.latitudeDelta * factor),
    longitudeDelta: Math.min(360, current.longitudeDelta * factor)
  };
}

export function mapViewport(bounds: MapRegion | null, size: { width: number; height: number } | null) {
  const region = bounds && fitMapRegion(bounds, size);
  // Layoutänderungen passen nur das Ziel von „Übersicht“ an. Ein neuer Key
  // würde die native Karte samt aktuellem Zoom und Mittelpunkt ersetzen.
  const regionKey = bounds ? JSON.stringify(bounds) : "";
  return { region, regionKey };
}
