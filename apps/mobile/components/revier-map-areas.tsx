import type { RevierMapArea, MapCoordinate } from "@hege/domain";
import { Polygon } from "react-native-maps";

function coordinate([longitude, latitude]: MapCoordinate) {
  return { latitude, longitude };
}

// MapView braucht die Polygone als direkte Kinder. Ausschlüsse zuletzt zeichnen,
// damit die Grenzfüllung ihre Kontur nicht abdunkelt.
export function renderMapAreas(areas: RevierMapArea[], dark: boolean) {
  const ordered = [...areas].sort(
    (a, b) => Number(a.kind === "exclusion") - Number(b.kind === "exclusion"),
  );
  return ordered.flatMap((area) => {
    const excluded = area.kind === "exclusion";
    const line = excluded
      ? dark
        ? "#ff8873"
        : "#b22e19"
      : dark
        ? "#83f5a1"
        : "#14623e";
    const fill = excluded ? "rgba(228,71,41,0.28)" : "rgba(50,166,91,0.09)";
    return area.polygons.flatMap(([outer, ...inner], index) => {
      if (!outer || outer.length < 3) return [];
      const coordinates = outer.map(coordinate);
      const holes = inner.map((ring) => ring.map(coordinate));
      const key = area.id + "-" + index;
      return [
        <Polygon
          key={key + "-outline"}
          coordinates={coordinates}
          holes={holes}
          strokeColor={dark ? "#09231d" : "#fffdf4"}
          strokeWidth={6}
          fillColor="transparent"
        />,
        <Polygon
          key={key}
          coordinates={coordinates}
          holes={holes}
          strokeColor={line}
          strokeWidth={3}
          fillColor={fill}
        />,
      ];
    });
  });
}
