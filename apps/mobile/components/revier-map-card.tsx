import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { Platform, Pressable, Text, View } from "react-native";
import MapView, { Marker, Polygon, PROVIDER_GOOGLE, type Region } from "react-native-maps";
import {
  canRoleAccess,
  mapBounds,
  type RevierMapData,
  type ReviereinrichtungListItem,
} from "@hege/domain";
import { useSessionSnapshot } from "../lib/session";
import { fetchRevierMap, fetchReviereinrichtungenList } from "../lib/api";
import { useThemeColors } from "../lib/theme";
import { cardSurface } from "../lib/surfaces";
import { FacilityIcon } from "./facility-icon";
import { viewCone } from "../lib/facility-map-overlays";
import { formatEinrichtungTyp } from "../lib/reviereinrichtung";
import { formatEinrichtungZustand } from "../lib/format";
import { buildInitialRegion } from "./map-preview.helpers";
import { describeRevierMapCard } from "../lib/revier-map-card.helpers";
import {
  clusterFacilityMarkers,
  markerModeForRegion,
  regionForCluster,
} from "../lib/facility-marker-layout";

const NO_FACILITIES: ReviereinrichtungListItem[] = [];

export function RevierMapCard({
  revierId,
  name,
  expanded = false,
  reloadToken = 0,
}: {
  revierId: string;
  name: string;
  expanded?: boolean;
  /** Erhöhen, um die Karte neu zu laden (z. B. beim Herunterziehen der Startseite). */
  reloadToken?: number;
}) {
  const [result, setResult] = useState<{
    revierId: string;
    map: RevierMapData | null;
    facilities: ReviereinrichtungListItem[];
  } | null>(null);
  const [error, setError] = useState(false);
  const [facilityError, setFacilityError] = useState(false);
  const [showPlaces, setShowPlaces] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [mapSize, setMapSize] = useState<{ width: number; height: number } | null>(null);
  const [visibleRegion, setVisibleRegion] = useState<Region | null>(null);
  const mapRef = useRef<MapView>(null);
  const theme = useThemeColors();
  const router = useRouter();
  const session = useSessionSnapshot().session;
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setError(false);
      setFacilityError(false);
      void Promise.allSettled([
        fetchRevierMap(),
        fetchReviereinrichtungenList(),
      ]).then(([mapResult, facilitiesResult]) => {
        if (!active) return;
        setError(mapResult.status === "rejected");
        setFacilityError(facilitiesResult.status === "rejected");
        setResult({
          revierId,
          map: mapResult.status === "fulfilled" ? mapResult.value.map : null,
          facilities:
            facilitiesResult.status === "fulfilled"
              ? facilitiesResult.value.filter(
                  (entry) => entry.revierId === revierId,
                )
              : [],
        });
      });
      return () => {
        active = false;
      };
    }, [revierId, reloadToken, retryCount]),
  );
  const map = result?.revierId === revierId ? result.map : null;
  const facilities =
    result?.revierId === revierId ? result.facilities : NO_FACILITIES;
  const boundaryRegion = useMemo(() => (map ? mapBounds(map.areas) : null), [map]);
  const zentrum = session?.revier.zentrum;
  // Ohne Grenzpunkte richtet sich die Karte nach den Einrichtungen aus.
  const region = useMemo(
    () =>
      boundaryRegion ??
      (facilities.length ? buildInitialRegion(zentrum, facilities) : null),
    [boundaryRegion, facilities, zentrum],
  );
  const regionKey = region ? JSON.stringify(region) : "";
  // Neue Ausgangslage (z. B. nach dem Neuladen): alte Sichtbereich-Werte verwerfen.
  useEffect(() => {
    setVisibleRegion(null);
  }, [regionKey]);
  const supported =
    Platform.OS === "ios" ||
    (Platform.OS === "android" &&
      Boolean(process.env.EXPO_PUBLIC_GOOGLE_MAPS_BROWSER_API_KEY));
  const loaded = result?.revierId === revierId;
  const activeRegion = visibleRegion ?? region;
  const markerMode = activeRegion ? markerModeForRegion(activeRegion) : "dot";
  const clusters = useMemo(
    () =>
      activeRegion
        ? clusterFacilityMarkers(
            facilities,
            activeRegion,
            // Vor dem ersten Layout mit der erwarteten Größe rechnen, damit alle
            // Marker gleich beim ersten Zeichnen da sind.
            mapSize ?? { width: 360, height: expanded ? 480 : 260 },
            markerMode,
          )
        : [],
    [facilities, activeRegion, mapSize, markerMode, expanded],
  );
  const clusterByFacility = useMemo(() => {
    const byId = new Map<string, (typeof clusters)[number]>();
    for (const cluster of clusters) {
      for (const item of cluster.items) byId.set(item.id, cluster);
    }
    return byId;
  }, [clusters]);
  const view = describeRevierMapCard({
    loaded,
    hasBoundary: Boolean(boundaryRegion),
    facilityCount: facilities.length,
    mapFailed: loaded && error,
    facilitiesFailed: loaded && facilityError,
    mapSupported: supported && Boolean(region),
  });
  return (
    <View
      style={[cardSurface(theme), { padding: 16, gap: 12 }]}
      testID="home-revier-map"
    >
      <Text style={{ color: theme.ink, fontSize: 20, fontWeight: "700" }}>
        Revierkarte
      </Text>
      <Text style={{ color: theme.ink }}>{name}</Text>
      {view.showMap && region ? (
        <MapView
          ref={mapRef}
          key={revierId + regionKey}
          style={{ height: expanded ? 480 : 260, borderRadius: 16 }}
          initialRegion={region}
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            setMapSize({ width, height });
          }}
          onRegionChangeComplete={(next) => setVisibleRegion(next)}
          provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
          accessibilityLabel={`Revierkarte ${name}, mit Grenze und Ausschlussflächen`}
        >
          {map?.areas.flatMap((area) =>
            area.polygons.map((polygon, index) => (
              <Polygon
                key={`${area.id}-${index}`}
                coordinates={polygon[0].map(([longitude, latitude]) => ({
                  latitude,
                  longitude,
                }))}
                holes={polygon
                  .slice(1)
                  .map((ring) =>
                    ring.map(([longitude, latitude]) => ({
                      latitude,
                      longitude,
                    })),
                  )}
                strokeColor={area.kind === "exclusion" ? "#b54326" : "#24613e"}
                fillColor={
                  area.kind === "exclusion"
                    ? "rgba(181,67,38,0.35)"
                    : "rgba(36,97,62,0.18)"
                }
                strokeWidth={2}
              />
            )),
          )}
          {/* Blickkegel nur nah herangezoomt, sonst überdecken sie die Karte. */}
          {markerMode === "full"
            ? facilities.map((entry) => {
                const cone = viewCone(entry.location, entry.orientationDegrees);
                return cone.length ? (
                  <Polygon
                    key={`view-${entry.id}`}
                    coordinates={cone}
                    fillColor="rgba(202,174,66,0.28)"
                    strokeColor="#CAAE42"
                    strokeWidth={2}
                  />
                ) : null;
              })
            : null}
          {/* Jede Einrichtung behält ihren eigenen Marker (stabiler key): iOS
              zeichnet nachträglich hinzugefügte Marker sonst teils nicht. Mitglieder
              einer Gruppe werden unsichtbar, die erste zeigt den Zähler. */}
          {facilities.map((entry) => {
            const cluster = clusterByFacility.get(entry.id);
            if (!cluster) return null;
            const grouped = cluster.items.length > 1;
            const lead = grouped && cluster.items[0].id === entry.id;
            if (grouped && !lead) {
              return (
                <Marker
                  key={entry.id}
                  coordinate={{ latitude: entry.location.lat, longitude: entry.location.lng }}
                  tappable={false}
                  zIndex={0}
                  anchor={{ x: 0.5, y: 0.5 }}
                >
                  {/* Durchsichtiger eigener Inhalt; ohne Inhalt zeigt iOS die rote Standardnadel. */}
                  <View
                    pointerEvents="none"
                    style={{ width: 2, height: 2, backgroundColor: "transparent" }}
                  />
                </Marker>
              );
            }
            const coordinate = {
              latitude: cluster.center.lat,
              longitude: cluster.center.lng,
            };
            if (lead) {
              return (
                <Marker
                  key={entry.id}
                  testID="revier-map-facility-cluster"
                  coordinate={coordinate}
                  zIndex={2}
                  anchor={{ x: 0.5, y: 0.5 }}
                  accessibilityLabel={`${cluster.items.length} Einrichtungen, zum Vergrößern tippen`}
                  onPress={() =>
                    activeRegion &&
                    mapRef.current?.animateToRegion(
                      regionForCluster(cluster.items, activeRegion),
                      300,
                    )
                  }
                >
                  <View
                    style={{
                      width: cluster.diameter,
                      height: cluster.diameter,
                      borderRadius: cluster.diameter / 2,
                      backgroundColor: "rgba(30,58,43,0.78)",
                      borderWidth: 1.5,
                      borderColor: "rgba(255,255,255,0.9)",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ color: "#fff", fontSize: 11, fontWeight: "700" }}>
                      {cluster.items.length}
                    </Text>
                  </View>
                </Marker>
              );
            }
            return (
              <Marker
                key={entry.id}
                testID={`revier-map-facility-${entry.id}`}
                coordinate={coordinate}
                zIndex={1}
                anchor={{ x: 0.5, y: 0.5 }}
                title={entry.name}
                description={`${formatEinrichtungTyp(entry.type)} · ${formatEinrichtungZustand(entry.status)}`}
                onCalloutPress={() =>
                  router.push(`/reviereinrichtung/${entry.id}` as never)
                }
              >
                {markerMode === "dot" ? (
                  <View
                    style={{
                      width: cluster.diameter,
                      height: cluster.diameter,
                      borderRadius: cluster.diameter / 2,
                      backgroundColor: "rgba(30,58,43,0.72)",
                      borderWidth: 1.5,
                      borderColor: "rgba(255,255,255,0.9)",
                    }}
                  />
                ) : (
                  <View
                    style={{
                      width: cluster.diameter,
                      height: cluster.diameter,
                      borderRadius: cluster.diameter / 2,
                      backgroundColor: "rgba(250,247,238,0.88)",
                      borderWidth: 1.5,
                      borderColor: theme.ink,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <FacilityIcon
                      type={entry.type}
                      color={theme.ink}
                      size={Math.round(cluster.diameter * 0.6)}
                    />
                  </View>
                )}
              </Marker>
            );
          })}
          {showPlaces
            ? map?.places?.map((place) => (
                <Marker
                  key={place.id}
                  coordinate={{
                    latitude: place.latitude,
                    longitude: place.longitude,
                  }}
                  title={place.name}
                  description={
                    place.locationCheck === "outside"
                      ? "Außerhalb der importierten Grenze · Zuordnung prüfen"
                      : place.locationCheck === "exclusion"
                        ? "In einer Ausschlussfläche · Zuordnung prüfen"
                        : "Originaler Kartenort · Zustand und Einrichtungstyp ungeprüft"
                  }
                  pinColor="#b57816"
                />
              ))
            : null}
        </MapView>
      ) : (
        <Text testID="revier-map-placeholder" style={{ color: theme.ink }}>
          {view.placeholder}
        </Text>
      )}
      {map ? (
        <Text style={{ color: theme.ink }}>
          Grün: Reviergrenze · Rot: Ausschlussflächen. Quelle: {map.source}.
          Keine amtliche Grenzfeststellung.
        </Text>
      ) : null}
      {view.facilityLine ? (
        <Text testID="revier-map-facility-count" style={{ color: theme.ink }}>
          {view.facilityLine}
        </Text>
      ) : null}
      {view.notices.map((notice) => (
        <Text key={notice} testID="revier-map-notice" style={{ color: theme.warning }}>
          {notice}
        </Text>
      ))}
      {view.canRetry ? (
        <Pressable
          testID="revier-map-retry"
          accessibilityRole="button"
          onPress={() => setRetryCount((value) => value + 1)}
          style={{ paddingVertical: 12 }}
        >
          <Text style={{ color: theme.ink, fontWeight: "600" }}>
            Erneut versuchen
          </Text>
        </Pressable>
      ) : null}
      {map?.places?.length ? (
        <>
          <Pressable
            testID="revier-map-places-toggle"
            accessibilityRole="button"
            accessibilityState={{ expanded: showPlaces }}
            onPress={() => setShowPlaces((value) => !value)}
            style={{ paddingVertical: 12 }}
          >
            <Text style={{ color: theme.ink, fontWeight: "600" }}>
              {showPlaces
                ? "Ungeprüfte Kartenorte ausblenden"
                : `Ungeprüfte Kartenorte einblenden (${map.places.length})`}
            </Text>
          </Pressable>
          {showPlaces ? (
            <Text style={{ color: theme.ink }}>
              Orange: ungeprüfte Kartenorte, keine bestätigten Einrichtungen.
              Typ, Zustand und Grenzzuordnung vor Ort prüfen.
            </Text>
          ) : null}
        </>
      ) : null}
      {!expanded && view.canExpand ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/revierkarte" as never)}
          style={{ paddingVertical: 12 }}
        >
          <Text style={{ color: theme.ink, fontWeight: "600" }}>
            Karte vergrößern
          </Text>
        </Pressable>
      ) : null}
      {session &&
      canRoleAccess(session.membership.role, "revier-map-manage") ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/revierkarte-erfassen" as never)}
          style={{ paddingVertical: 12 }}
        >
          <Text style={{ color: theme.ink, fontWeight: "600" }}>
            Grenze per GPS aufzeichnen
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
