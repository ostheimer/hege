import { describe, expect, it } from "vitest";

import {
  MARKER_DIAMETER,
  clusterFacilityMarkers,
  markerModeForRegion,
  type MarkerPoint
} from "./facility-marker-layout";

const region = { latitude: 48.3, longitude: 16.8, latitudeDelta: 0.1, longitudeDelta: 0.2 };
const size = { width: 360, height: 260 };

function point(id: string, lat: number, lng: number): MarkerPoint {
  return { id, location: { lat, lng } };
}

/** Bildschirmabstand zweier Kreismittelpunkte in Punkten (gleiche Projektion wie im Helper). */
function screenDistance(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const dx = ((a.lng - b.lng) / region.longitudeDelta) * size.width;
  const dy = ((a.lat - b.lat) / region.latitudeDelta) * size.height;
  return Math.hypot(dx, dy);
}

describe("markerModeForRegion", () => {
  it("zeigt auf Reviergröße nur kleine Punkte", () => {
    expect(markerModeForRegion({ latitudeDelta: 0.1 })).toBe("dot");
  });

  it("zeigt mittlere Symbole bei mittlerem Zoom", () => {
    expect(markerModeForRegion({ latitudeDelta: 0.02 })).toBe("icon");
  });

  it("zeigt volle Symbole samt Blickkegel erst nah herangezoomt", () => {
    expect(markerModeForRegion({ latitudeDelta: 0.005 })).toBe("full");
  });
});

describe("clusterFacilityMarkers", () => {
  it("lässt weit auseinanderliegende Einrichtungen einzeln", () => {
    const clusters = clusterFacilityMarkers(
      [point("a", 48.28, 16.72), point("b", 48.32, 16.88)],
      region,
      size,
      "dot"
    );
    expect(clusters).toHaveLength(2);
    expect(clusters.every((cluster) => cluster.items.length === 1)).toBe(true);
  });

  it("fasst Einrichtungen zusammen, deren Kreise sich berühren würden", () => {
    const clusters = clusterFacilityMarkers(
      [point("a", 48.3, 16.8), point("b", 48.3002, 16.8002), point("c", 48.3004, 16.7998)],
      region,
      size,
      "dot"
    );
    expect(clusters).toHaveLength(1);
    expect(clusters[0].items.map((item) => item.id).sort()).toEqual(["a", "b", "c"]);
  });

  it("garantiert, dass sich keine zwei angezeigten Kreise berühren", () => {
    const items = Array.from({ length: 40 }, (_, index) =>
      point(`p${index}`, 48.26 + ((index * 37) % 80) / 1000, 16.71 + ((index * 53) % 180) / 1000)
    );
    for (const mode of ["dot", "icon", "full"] as const) {
      const clusters = clusterFacilityMarkers(items, region, size, mode);
      for (let i = 0; i < clusters.length; i += 1) {
        for (let j = i + 1; j < clusters.length; j += 1) {
          const minimum = (clusters[i].diameter + clusters[j].diameter) / 2;
          expect(screenDistance(clusters[i].center, clusters[j].center)).toBeGreaterThan(minimum);
        }
      }
      expect(clusters.reduce((sum, cluster) => sum + cluster.items.length, 0)).toBe(40);
    }
  });

  it("verwendet für Einzelpunkte den Durchmesser der Zoomstufe", () => {
    const [single] = clusterFacilityMarkers([point("a", 48.3, 16.8)], region, size, "dot");
    expect(single.diameter).toBe(MARKER_DIAMETER.dot);
  });

  it("ist bei gleicher Eingabe stabil", () => {
    const items = [point("b", 48.3, 16.8), point("a", 48.3001, 16.8001)];
    const first = clusterFacilityMarkers(items, region, size, "dot");
    const second = clusterFacilityMarkers([...items].reverse(), region, size, "dot");
    expect(first.map((cluster) => cluster.id)).toEqual(second.map((cluster) => cluster.id));
  });
});
