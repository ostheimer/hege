/**
 * Darstellung der Einrichtungen auf der Revierkarte (#209).
 *
 * Auf Reviergröße sind Einrichtungen nur kleine Punkte; nah beieinander
 * liegende Punkte werden zu einem Zähler zusammengefasst, damit sich keine
 * zwei Kreise berühren. Volle Symbole und Blickkegel erst beim Hineinzoomen.
 */
export type MarkerMode = "dot" | "icon" | "full";

export interface MarkerPoint {
  id: string;
  location: { lat: number; lng: number };
}

export interface MapRegion {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

export interface MarkerCluster<T extends MarkerPoint> {
  id: string;
  center: { lat: number; lng: number };
  items: T[];
  /** Durchmesser des Kreises in Bildschirmpunkten. */
  diameter: number;
}

/** Durchmesser einzelner Einrichtungen je Zoomstufe. */
export const MARKER_DIAMETER: Record<MarkerMode, number> = { dot: 12, icon: 26, full: 40 };
/** Durchmesser eines Zählers für zusammengefasste Einrichtungen. */
export const CLUSTER_DIAMETER: Record<MarkerMode, number> = { dot: 22, icon: 28, full: 32 };
/** Mindestabstand zwischen zwei Kreisrändern. */
const MARKER_GAP = 4;

export function markerModeForRegion(region: { latitudeDelta: number }): MarkerMode {
  if (region.latitudeDelta > 0.03) return "dot";
  if (region.latitudeDelta > 0.008) return "icon";
  return "full";
}

export function clusterFacilityMarkers<T extends MarkerPoint>(
  items: T[],
  region: MapRegion,
  size: { width: number; height: number },
  mode: MarkerMode
): MarkerCluster<T>[] {
  const toScreen = (lat: number, lng: number) => ({
    x: ((lng - region.longitude) / region.longitudeDelta) * size.width,
    y: ((region.latitude - lat) / region.latitudeDelta) * size.height
  });
  const build = (unsorted: T[]): MarkerCluster<T> => {
    // Sortiert, damit das erste Mitglied stabil den Zähler trägt.
    const members = [...unsorted].sort((a, b) => a.id.localeCompare(b.id));
    const lat = members.reduce((sum, item) => sum + item.location.lat, 0) / members.length;
    const lng = members.reduce((sum, item) => sum + item.location.lng, 0) / members.length;
    const ids = members.map((item) => item.id);
    return {
      id: ids.length === 1 ? ids[0] : `cluster:${ids.join(",")}`,
      center: { lat, lng },
      items: members,
      diameter: members.length === 1 ? MARKER_DIAMETER[mode] : CLUSTER_DIAMETER[mode]
    };
  };

  let clusters = [...items].sort((a, b) => a.id.localeCompare(b.id)).map((item) => build([item]));
  // Solange sich zwei Kreise berühren, das nächstliegende Paar zusammenfassen.
  for (;;) {
    let best: { i: number; j: number; overlap: number } | null = null;
    for (let i = 0; i < clusters.length; i += 1) {
      const a = toScreen(clusters[i].center.lat, clusters[i].center.lng);
      for (let j = i + 1; j < clusters.length; j += 1) {
        const b = toScreen(clusters[j].center.lat, clusters[j].center.lng);
        const minimum = (clusters[i].diameter + clusters[j].diameter) / 2 + MARKER_GAP;
        const overlap = minimum - Math.hypot(a.x - b.x, a.y - b.y);
        if (overlap > 0 && (!best || overlap > best.overlap)) best = { i, j, overlap };
      }
    }
    if (!best) return clusters;
    const merged = build([...clusters[best.i].items, ...clusters[best.j].items]);
    clusters = clusters.filter((_, index) => index !== best!.i && index !== best!.j);
    clusters.push(merged);
    clusters.sort((a, b) => a.id.localeCompare(b.id));
  }
}

/** Ausschnitt, der beim Antippen eines Zählers alle seine Einrichtungen zeigt. */
export function regionForCluster(items: MarkerPoint[], current: MapRegion): MapRegion {
  const lats = items.map((item) => item.location.lat);
  const lngs = items.map((item) => item.location.lng);
  const south = Math.min(...lats), north = Math.max(...lats);
  const west = Math.min(...lngs), east = Math.max(...lngs);
  return {
    latitude: (south + north) / 2,
    longitude: (west + east) / 2,
    latitudeDelta: Math.max((north - south) * 2.5, current.latitudeDelta / 4, 0.002),
    longitudeDelta: Math.max((east - west) * 2.5, current.longitudeDelta / 4, 0.002)
  };
}
