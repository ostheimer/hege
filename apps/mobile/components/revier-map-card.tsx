import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import MapView, {
  Marker,
  Polygon,
  PROVIDER_GOOGLE,
  type Region,
} from "react-native-maps";
import {
  canRoleAccess,
  mapBounds,
  type RevierMapData,
  type ReviereinrichtungListItem,
} from "@hege/domain";
import { useSessionSnapshot } from "../lib/session";
import { fetchRevierMap, fetchReviereinrichtungenList } from "../lib/api";
import { darkColors, useThemeColors } from "../lib/theme";
import { cardSurface } from "../lib/surfaces";
import { FacilityIcon } from "./facility-icon";
import { viewCone } from "../lib/facility-map-overlays";
import { formatEinrichtungTyp } from "../lib/reviereinrichtung";
import { formatEinrichtungZustand } from "../lib/format";
import { buildInitialRegion } from "./map-preview.helpers";
import { MapAction, MapControls } from "./revier-map-controls";
import { renderMapAreas } from "./revier-map-areas";
import {
  describeRevierMapCard,
  fitMapRegion,
  zoomMapRegion,
} from "../lib/revier-map-card.helpers";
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
  const [showInfo, setShowInfo] = useState(false);
  const [showPlaces, setShowPlaces] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [mapSize, setMapSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [visibleRegion, setVisibleRegion] = useState<Region | null>(null);
  const mapRef = useRef<MapView>(null);
  const theme = useThemeColors();
  const dark = theme === darkColors;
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
  const boundaryRegion = useMemo(
    () => (map ? mapBounds(map.areas) : null),
    [map],
  );
  // Ein entferntes Revierzentrum würde den Ausschnitt ohne Grenze zu weit aufziehen.
  const bounds = useMemo(
    () =>
      boundaryRegion ??
      (facilities.length ? buildInitialRegion(undefined, facilities) : null),
    [boundaryRegion, facilities],
  );
  const region = useMemo(
    () => bounds && fitMapRegion(bounds, mapSize),
    [bounds, mapSize],
  );
  const polygons = useMemo(
    () => (map ? renderMapAreas(map.areas, dark) : null),
    [map, dark],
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
      activeRegion && mapSize
        ? clusterFacilityMarkers(facilities, activeRegion, mapSize, markerMode)
        : [],
    [facilities, activeRegion, mapSize, markerMode],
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
  const infoButton = (
    <MapAction
      label="Kartenhinweise"
      icon={showInfo ? "close" : "information-circle-outline"}
      expanded={showInfo}
      onPress={() => setShowInfo(!showInfo)}
    />
  );
  return (
    <View
      style={expanded ? styles.full : [cardSurface(theme), styles.card]}
      testID={expanded ? "expanded-revier-map" : "home-revier-map"}
    >
      <View style={[styles.header, expanded && styles.fullHeader]}>
        {expanded && (
          <MapAction
            label="Zurück"
            icon="chevron-back"
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace("/")
            }
          />
        )}
        <Text
          accessibilityRole="header"
          style={[
            styles.title,
            expanded && styles.centered,
            { color: theme.ink },
          ]}
        >
          Revierkarte
        </Text>
        {infoButton}
      </View>
      {view.showMap && region ? (
        <View
          style={expanded ? styles.full : styles.preview}
          onLayout={({ nativeEvent: { layout } }) => {
            if (layout.width > 0 && layout.height > 0) {
              setMapSize({ width: layout.width, height: layout.height });
            }
          }}
        >
          {mapSize && (
            <MapView
              ref={mapRef}
              key={revierId + regionKey}
              style={StyleSheet.absoluteFill}
              initialRegion={region}
              rotateEnabled={false}
              pitchEnabled={false}
              userInterfaceStyle={dark ? "dark" : "light"}
              onRegionChangeComplete={(next) => setVisibleRegion(next)}
              provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
              accessibilityLabel={`Revierkarte ${name}`}
            >
              {polygons}
              {/* Blickkegel nur nah herangezoomt, sonst überdecken sie die Karte. */}
              {markerMode === "full"
                ? facilities.map((entry) => {
                    const cone = viewCone(
                      entry.location,
                      entry.orientationDegrees,
                    );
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
                      coordinate={{
                        latitude: entry.location.lat,
                        longitude: entry.location.lng,
                      }}
                      tappable={false}
                      zIndex={0}
                      anchor={{ x: 0.5, y: 0.5 }}
                    >
                      {/* Durchsichtiger eigener Inhalt; ohne Inhalt zeigt iOS die rote Standardnadel. */}
                      <View
                        pointerEvents="none"
                        style={{
                          width: 2,
                          height: 2,
                          backgroundColor: "transparent",
                        }}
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
                        <Text
                          style={{
                            color: "#fff",
                            fontSize: 11,
                            fontWeight: "700",
                          }}
                        >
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
                          backgroundColor: theme.background,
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
          )}
        </View>
      ) : (
        <Text testID="revier-map-placeholder" style={{ color: theme.ink }}>
          {view.placeholder}
        </Text>
      )}
      {expanded && view.showMap && region && activeRegion && (
        <MapControls
          onReset={() => mapRef.current?.animateToRegion(region, 300)}
          onZoom={(factor) =>
            mapRef.current?.animateToRegion(
              zoomMapRegion(activeRegion, factor),
              250,
            )
          }
        />
      )}
      {!expanded && view.canExpand && (
        <MapAction
          label="Karte vergrößern"
          icon="expand-outline"
          showLabel
          onPress={() => router.push("/revierkarte" as never)}
        />
      )}
      {showPlaces && !!map?.places?.length && view.showMap && (
        <Text style={{ color: theme.warning, textAlign: "center", padding: 4 }}>
          Orange markierte Orte sind ungeprüft.
        </Text>
      )}
      {view.notices.map((notice) => (
        <Text
          key={notice}
          testID="revier-map-notice"
          style={[{ color: theme.warning }, expanded && styles.notice]}
        >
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
      {showInfo && (
        <ScrollView
          style={
            expanded
              ? [styles.panel, { backgroundColor: theme.background }]
              : undefined
          }
          scrollEnabled={expanded}
          contentContainerStyle={styles.details}
        >
          <Text style={{ color: theme.ink, fontWeight: "700" }}>{name}</Text>
          {boundaryRegion && map && (
            <Text style={{ color: theme.ink }}>
              Grün: Reviergrenze · Rot: Ausschlussflächen. Quelle: {map.source}.
              {!/nicht amtlich/i.test(map.source) &&
                " Keine amtliche Grenzfeststellung."}
            </Text>
          )}
          {view.facilityLine && (
            <Text
              testID="revier-map-facility-count"
              style={{ color: theme.ink }}
            >
              {view.facilityLine}
            </Text>
          )}
          {map?.places?.length ? (
            <>
              <Pressable
                testID="revier-map-places-toggle"
                accessibilityRole="button"
                accessibilityState={{ expanded: showPlaces }}
                onPress={() => {
                  setShowPlaces((value) => !value);
                  if (expanded) setShowInfo(false);
                }}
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
                  Diese Orte sind keine bestätigten Einrichtungen. Typ, Zustand
                  und Grenzzuordnung vor Ort prüfen.
                </Text>
              ) : null}
            </>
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
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  full: { flex: 1 },
  card: { padding: 16, paddingVertical: 8, gap: 8 },
  header: { flexDirection: "row", alignItems: "center" },
  fullHeader: { paddingHorizontal: 8, paddingVertical: 2 },
  title: { flex: 1, fontSize: 20, fontWeight: "700" },
  centered: { textAlign: "center", fontSize: 18 },
  preview: { height: 260, borderRadius: 16, overflow: "hidden" },
  panel: { position: "absolute", top: 50, left: 0, right: 0, maxHeight: "60%" },
  notice: { paddingHorizontal: 16, paddingBottom: 8, textAlign: "center" },
  details: { padding: 16, gap: 12 },
});
