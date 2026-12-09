# Projektwissen

hege ist eine Reviermanagement-Plattform für Jagdgesellschaften in Österreich (pnpm-Monorepo
mit Turbo): Web-Backoffice (`apps/web`), Expo-Mobile-App für Jäger im Feld (`apps/mobile`) und
gemeinsame Pakete (`packages/domain`, `tokens`, `icons`). Stand, Schnellstart, Umgebungs-
variablen und Befehle stehen in `README.md`, Architektur und Fachdokumente in `docs/`.

## Programm für dieses Projekt

Dieses Projekt läuft in **Codex**: PM und alle Arbeits-Chats sitzen dort. Aus Claude Code wird an diesem
Projekt nicht gearbeitet. Überschneidungen mit anderen Projekten werden über ein GitHub-Issue abgestimmt.
(Entscheidung des Inhabers, 09.12.2026)

## Sprache und Produktentscheidungen

- Die Projektdokumentation ist auf Deutsch. Produktsprache der App ist Deutsch für Österreich
  (`de-AT`).
- Kartenfunktionen in Web und Mobile orientieren sich an Google Maps (`docs/maps-google-v1.md`).

## Tech-Stack

- Web: Next.js App Router; die produktive API liegt unter `apps/web/src/app/api/v1/`.
  `apps/api` ist eine Übergangs-API (Referenz aus der Demo- und Migrationsphase) und nicht die
  Zielarchitektur.
- Mobile: Expo/React Native im Bare Workflow; EAS Build und EAS Update (`apps/mobile/eas.json`).
- Daten: Drizzle ORM auf PostgreSQL/PostGIS (Neon); Storage über S3-kompatible APIs
  (Cloudflare R2, lokal MinIO).
- Tests: Vitest für Domain/Web/Mobile, Playwright für Web-E2E (`pnpm test:e2e`, isolierte
  lokale E2E-Datenbank), Maestro für iOS-Simulator-Flows (`pnpm mobile:e2e:ios:*`).

## Umgebungen und Deploy

- Production: `https://hege.app` (Vercel, API unter `https://hege.app/api/v1`), DNS bei
  Cloudflare. Im Repo gibt es keine `vercel.json`; Deployments entstehen über Vercel.
- Ablauf eines Merges auf `main` (ohne manuellen Eingriff, #232):
  1. Vercel baut das Production-Deployment und sendet `repository_dispatch`
     `vercel.deployment.ready`, bevor `hege.app` umgeschaltet wird.
  2. `release-check.yml` prüft genau dieses Deployment über seine Deployment-URL
     (`smoke:release`) und setzt am deployten Commit den Status
     `Vercel - hege: release-check`.
  3. Vercel verlangt diesen Status unter „Deployment Checks“ (Production) und schaltet
     `hege.app` erst bei `success` um. Schlägt der Check fehl, bleibt die alte Version live.
  4. Nach dem Umschalten (`vercel.deployment.promoted`) prüft `production-smoke.yml`
     `https://hege.app` selbst.
  Einen Check nicht mehr über `deployment_status` an die Freigabe binden: Dieses Ereignis
  sendet Vercel erst nach bestandenen Deployment Checks. Ein Workflow mit
  `repository_dispatch` startet nur, wenn er auf `main` liegt. Manueller Lauf:
  `workflow_dispatch` (setzt keinen Commit-Status). Bleibt ein Deployment auf „Waiting for
  checks“, den zugehörigen Lauf von `release-check.yml` erneut starten („Re-run“), nicht
  den Check in Vercel entfernen. `preview-smoke.yml` läuft weiter bei
  `deployment_status` für Previews (Smoke: `pnpm --filter @hege/web smoke:preview <url>`
  bzw. `smoke:release <url>`).
- Datenbank: genau ein dauerhafter Neon-Branch `main` für Vercel Production (Integration über
  den Vercel Marketplace, verwaltet `DATABASE_URL` und `DATABASE_URL_UNPOOLED` für
  Migrationen). `Vercel Preview` hat keine dauerhafte Cloud-Datenbank und keinen Zugriff auf
  Production; lokal laufen Postgres/PostGIS und MinIO (siehe README, Schnellstart).
- Der Neon-Branch `main` muss als geschützt markiert bleiben. Vor Änderungen oder Löschungen
  an Datenbank-Branches prüfen, welche Endpunkte tatsächlich in den Vercel-Produktions-
  variablen stehen.
- Ohne laufende Datenbank bietet `HEGE_USE_DEMO_STORE=true` einen read-only Fallback.

## Bestehende Code-Muster

- Der Mobile-Bereich `Meldungen` liegt in `apps/mobile/app/(tabs)/revierarbeit.tsx`; keine
  parallele `meldungen.tsx` anlegen.
- Mobile Card-Flächen über `cardSurface(theme)`, Feedback über `FeedbackBanner`, Status über
  `Badge`.
- Rollenrechte aus `packages/domain/src/permissions.ts` ableiten; keine neuen lokalen
  Rollenlisten einführen.
- Rollen- und Zustandslabels über die vorhandenen `formatRoleLabel`-/`formatEinrichtungZustand`-
  Helper anzeigen (`apps/web/src/lib/labels.ts`, `apps/mobile/lib/format.ts`).
- Neue Mobile-Listen unterstützen Pull-to-Refresh; keinen separaten Aktualisieren-Button
  ergänzen.
- Reviermeldung-zu-Aufgabe nutzt `sourceType: "reviermeldung"` und `sourceId`.
