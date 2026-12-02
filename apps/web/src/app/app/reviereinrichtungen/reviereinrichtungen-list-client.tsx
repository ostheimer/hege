"use client";

import type { EinrichtungTyp, EinrichtungZustand, ReviereinrichtungListItem } from "@hege/domain";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

import { ListFilterChips } from "../../../components/list-filter-chips";
import { ListSearchBar } from "../../../components/list-search-bar";
import { StateView } from "../../../components/state-view";
import { formatEinrichtungTyp, formatEinrichtungZustand } from "../../../lib/labels";
import { filterBySearch, hasActiveSearch } from "../../../lib/list-search";

type TypFilter = "alle" | EinrichtungTyp;
type ZustandFilter = "alle" | EinrichtungZustand;
type ReviereinrichtungSortKey =
  | "nach-name"
  | "kontrolle-aelteste"
  | "kontrolle-neueste"
  | "offene-wartungen";

function compareReviereinrichtung(
  left: ReviereinrichtungListItem,
  right: ReviereinrichtungListItem,
  key: ReviereinrichtungSortKey
): number {
  switch (key) {
    case "nach-name":
      return left.name.localeCompare(right.name, "de-AT");
    case "kontrolle-aelteste":
      // Wartungs-Priorisierung: noch nie kontrolliert -> ganz oben,
      // dann aelteste Kontrolle zuerst.
      return (
        compareLastControl(left.letzteKontrolleAt, right.letzteKontrolleAt) ||
        left.name.localeCompare(right.name, "de-AT")
      );
    case "kontrolle-neueste":
      return (
        compareLastControl(right.letzteKontrolleAt, left.letzteKontrolleAt) ||
        left.name.localeCompare(right.name, "de-AT")
      );
    case "offene-wartungen":
      // Absteigend: meiste Wartungen zuerst.
      return (
        right.offeneWartungen - left.offeneWartungen ||
        left.name.localeCompare(right.name, "de-AT")
      );
    default:
      return 0;
  }
}

/**
 * `null`/`undefined` (= nie kontrolliert) wird wie ein sehr alter Zeitpunkt
 * behandelt: bei "aelteste Kontrolle zuerst" landet er oben, was die
 * fachliche Erwartung der Revierleitung trifft (offene Wartung priorisieren).
 */
function compareLastControl(
  left: string | null | undefined,
  right: string | null | undefined
): number {
  const leftKey = left ?? "";
  const rightKey = right ?? "";
  return leftKey.localeCompare(rightKey);
}

interface ReviereinrichtungenListClientProps {
  entries: ReviereinrichtungListItem[];
  canDelete?: boolean;
}

/**
 * Suchbare Liste der Reviereinrichtungen. Wird vom Server-Page in
 * `app/(tabs)/reviereinrichtungen/page.tsx` als Client-Boundary
 * verwendet, sobald die Liste interaktiv werden soll.
 */
export function ReviereinrichtungenListClient({
  entries,
  canDelete = false
}: ReviereinrichtungenListClientProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteMessage, setDeleteMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function handleDelete(entry: ReviereinrichtungListItem) {
    const confirmed = window.confirm(
      `Reviereinrichtung „${entry.name}" mit ${entry.photos.length} Foto(s) endgültig löschen? Das lässt sich nicht rückgängig machen.`
    );
    if (!confirmed) return;

    setDeletingId(entry.id);
    setDeleteMessage(null);

    try {
      const response = await fetch(`/api/v1/reviereinrichtungen/${encodeURIComponent(entry.id)}`, {
        method: "DELETE"
      });
      const payload = (await response.json().catch(() => null)) as
        | { error?: { message?: string } }
        | null;

      if (!response.ok) {
        setDeleteMessage({
          kind: "error",
          text: payload?.error?.message ?? "Die Reviereinrichtung konnte nicht gelöscht werden."
        });
        return;
      }

      setDeleteMessage({ kind: "ok", text: `„${entry.name}" wurde gelöscht.` });
      startTransition(() => {
        router.refresh();
      });
    } catch {
      setDeleteMessage({
        kind: "error",
        text: "Die Reviereinrichtung konnte nicht gelöscht werden. Bitte Verbindung prüfen und erneut versuchen."
      });
    } finally {
      setDeletingId(null);
    }
  }
  const [search, setSearch] = useState("");
  const [typFilter, setTypFilter] = useState<TypFilter>("alle");
  const [zustandFilter, setZustandFilter] = useState<ZustandFilter>("alle");
  const [sortKey, setSortKey] = useState<ReviereinrichtungSortKey>("nach-name");

  const filteredByChips = useMemo(() => {
    return entries.filter((entry) => {
      if (typFilter !== "alle" && entry.type !== typFilter) return false;
      if (zustandFilter !== "alle" && entry.status !== zustandFilter) return false;
      return true;
    });
  }, [entries, typFilter, zustandFilter]);

  const visibleEntries = useMemo(
    () =>
      [
        ...filterBySearch(filteredByChips, search, (entry) =>
          [
            entry.name,
            entry.type,
            entry.status,
            entry.beschreibung ?? "",
            entry.location.label ?? ""
          ].join(" ")
        )
      ].sort((left, right) => compareReviereinrichtung(left, right, sortKey)),
    [filteredByChips, search, sortKey]
  );
  const searchActive = hasActiveSearch(search);
  const filterActive =
    typFilter !== "alle" || zustandFilter !== "alle" || sortKey !== "nach-name";

  function resetAllFilters() {
    setSearch("");
    setTypFilter("alle");
    setZustandFilter("alle");
    setSortKey("nach-name");
  }
  const resultLabel =
    searchActive || filterActive
      ? `${visibleEntries.length} von ${entries.length}`
      : `${entries.length} Einträge`;

  return (
    <>
      <ListSearchBar
        value={search}
        onChange={setSearch}
        placeholder="Suche Name, Typ, Zustand oder Lagebezeichnung"
        resultLabel={resultLabel}
      />

      <ListFilterChips<TypFilter>
        eyebrow="Typ"
        ariaLabel="Einrichtungs-Typ filtern"
        value={typFilter}
        onChange={setTypFilter}
        options={[
          { key: "alle", label: "Alle" },
          { key: "hochstand", label: "Hochstand" },
          { key: "kanzel", label: "Kanzel" },
          { key: "ansitzleiter", label: "Ansitzleiter" },
          { key: "drueckjagdbock", label: "Drückjagdbock" },
          { key: "bodenstand", label: "Bodenstand" },
          { key: "fuetterung", label: "Fütterung" },
          { key: "salzlecke", label: "Salzlecke" },
          { key: "kirrung", label: "Kirrung" },
          { key: "kamera", label: "Kamera" },
          { key: "wildacker", label: "Wildacker" },
          { key: "wasserstelle", label: "Wasserstelle" },
          { key: "suhle", label: "Suhle" },
          { key: "jagdhuette", label: "Jagdhütte" },
          { key: "wildzaun", label: "Wildzaun" },
          { key: "schranke", label: "Schranke" },
          { key: "jagdsteig", label: "Jagdsteig" },
          { key: "wildrettungspunkt", label: "Wildrettungspunkt" }
        ]}
      />

      <ListFilterChips<ZustandFilter>
        eyebrow="Zustand"
        ariaLabel="Zustand filtern"
        value={zustandFilter}
        onChange={setZustandFilter}
        options={[
          { key: "alle", label: "Alle" },
          { key: "gut", label: "Gut" },
          { key: "wartung-faellig", label: "Wartung fällig" },
          { key: "gesperrt", label: "Gesperrt" }
        ]}
      />

      <ListFilterChips<ReviereinrichtungSortKey>
        eyebrow="Sortierung"
        ariaLabel="Reviereinrichtungen sortieren"
        value={sortKey}
        onChange={setSortKey}
        options={[
          { key: "nach-name", label: "Nach Name" },
          { key: "kontrolle-aelteste", label: "Älteste Kontrolle zuerst" },
          { key: "kontrolle-neueste", label: "Neueste Kontrolle zuerst" },
          { key: "offene-wartungen", label: "Offene Wartungen" }
        ]}
      />

      {deleteMessage ? (
        <div aria-live="polite" className="form-messages">
          <p className={deleteMessage.kind === "ok" ? "feedback feedback-success" : "feedback feedback-error"}>{deleteMessage.text}</p>
        </div>
      ) : null}
      {entries.length > 0 && visibleEntries.length === 0 ? (
        <StateView
          mode="empty"
          title="Keine Treffer"
          description={
            searchActive
              ? `Mit der aktuellen Suche („${search}") und den gesetzten Filtern findet sich keine Einrichtung.`
              : "Mit den aktuellen Filtern findet sich keine Einrichtung."
          }
          action={{ label: "Filter zurücksetzen", onClick: resetAllFilters }}
        />
      ) : (
        <div className="card-grid">
          {visibleEntries.map((entry) => (
            <article key={entry.id} className="detail-card">
              {entry.photos[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={entry.photos[0].url}
                  alt={entry.photos[0].title}
                  style={{
                    width: "100%",
                    aspectRatio: "16 / 9",
                    objectFit: "cover",
                    borderRadius: 10,
                    background: "var(--surface-soft)",
                  }}
                />
              ) : null}
              <div className="detail-card-header">
                <div>
                  <p className="eyebrow">{formatEinrichtungTyp(entry.type)}</p>
                  <h2>{entry.name}</h2>
                </div>
                <span
                  className={
                    entry.status === "gut" ? "status-pill status-ok" : "status-pill status-warning"
                  }
                >
                  {formatEinrichtungZustand(entry.status)}
                </span>
              </div>

              <p>{entry.beschreibung ?? "Keine Beschreibung hinterlegt."}</p>
              <strong>{entry.location.label ?? "Ohne Lagebezeichnung"}</strong>
              <p>
                {entry.location.lat.toFixed(4)}, {entry.location.lng.toFixed(4)}
              </p>
              {entry.orientationDegrees !== undefined ? (
                <p>Ausrichtung: {Math.round(entry.orientationDegrees)}°</p>
              ) : null}

              <div className="simple-list">
                <div>
                  <strong>Letzte Kontrolle</strong>
                  <span>
                    {entry.letzteKontrolleAt
                      ? new Date(entry.letzteKontrolleAt).toLocaleString("de-AT")
                      : "Noch keine Kontrolle"}
                  </span>
                </div>
                <div>
                  <strong>Offene Wartungen</strong>
                  <span>{entry.offeneWartungen}</span>
                </div>
                <div>
                  <strong>Kontrollen gesamt</strong>
                  <span>{entry.kontrollen.length}</span>
                </div>
                <div>
                  <strong>Fotos</strong>
                  <span>{entry.photos.length}</span>
                </div>
              </div>
              {canDelete ? (
                <div className="section-actions">
                  <button
                    type="button"
                    className="button-control button-control-danger"
                    disabled={deletingId !== null}
                    onClick={() => void handleDelete(entry)}
                  >
                    {deletingId === entry.id ? "Wird gelöscht …" : "Einrichtung löschen"}
                  </button>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </>
  );
}
