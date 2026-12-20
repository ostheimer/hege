# Agent-Zugang (Agent-Schlüssel)

Agenten (Claude- und Codex-Chats) arbeiten auf hege.app mit einem eigenen Agent-Konto und
einem widerrufbaren Agent-Schlüssel, nicht mit der Sitzung oder PIN eines Menschen.
Entscheidung vom 02.12.2026, Issue #236.

## So nutzt ein Agent den Schlüssel

Der Schlüssel liegt nur lokal auf Andreas' Rechner in `~/.config/hege/agent.env`
(Rechte 600, nie im Repo, nie in Chats oder Issues):

```bash
source ~/.config/hege/agent.env
curl -s -H "Authorization: Bearer $HEGE_AGENT_KEY" https://hege.app/api/v1/reviereinrichtungen
```

- Der Schlüssel gilt nur für die API unter `/api/...`. Webseiten, Token-Refresh,
  Impersonation und die Plattform-Verwaltung lehnen ihn ab.
- Rechte ergeben sich aus der Rolle der Agent-Mitgliedschaft (`packages/domain/src/permissions.ts`).
  Das erste Agent-Konto hat die Rolle `schriftfuehrer` in der Jagdgesellschaft Gänserndorf.
- Den Schlüssel nie ausgeben, loggen oder in Dateien im Repo schreiben.

## Sicherheit

- Format `hege_agent_<Kennung>_<Geheimnis>`. In der Datenbank (`agent_api_keys`) steht nur der
  SHA-256-Hash des Geheimnisses. Das Geheimnis wird beim Anlegen genau einmal ausgeliefert.
- Jeder Schlüssel hat ein Ablaufdatum (1 bis 365 Tage, Standard 90).
- Ein Widerruf wirkt ab der nächsten Anfrage.
- Jede Anfrage mit Agent-Schlüssel erzeugt im Plattform-Protokoll (`platform_audit_log`) einen
  Eintrag „Agent-Aktion“ mit Agent-Konto, Schlüssel-Kennung, Methode und Pfad (ohne Query).
  Kann der Eintrag nicht geschrieben werden, wird die Anfrage abgelehnt. Das Protokoll ist für
  Plattform-Admins unter `/app/benutzer` sichtbar.
- Methode und Pfad stempelt die Middleware (`apps/web/src/middleware.ts`) mit einer HMAC-Signatur
  über `AUTH_TOKEN_SECRET`; Anfragen ohne gültigen Stempel werden abgelehnt.
- Agent-Konten haben eine unbekannte Zufalls-PIN und melden sich nie mit E-Mail und PIN an.
  Sie sind in `agent_accounts` markiert; nur für diese Konten lassen sich Schlüssel anlegen.

## Verwaltung

Plattform-Admins (nie mit Agent-Schlüssel):

| Aufruf | Zweck |
| --- | --- |
| `GET /api/v1/platform/agent-keys` | Schlüssel auflisten (ohne Geheimnis) |
| `POST /api/v1/platform/agent-keys` mit `{ membershipId, label, expiresInDays? }` | Schlüssel anlegen, Antwort enthält einmalig `secret` |
| `DELETE /api/v1/platform/agent-keys/<id>` | Schlüssel widerrufen |

Verwaltungsskript (Agent-Konto anlegen, Notfall-Widerruf), arbeitet gegen
`DATABASE_URL_UNPOOLED`; jede nicht-lokale Datenbank verlangt `--target <Hostname>`:

```bash
pnpm --filter @hege/web agent-key list
pnpm --filter @hege/web agent-key create-account --actor-email <E-Mail> --name "Agent (Claude/Codex)" --revier <Revier-ID> --role schriftfuehrer
pnpm --filter @hege/web agent-key create-key --actor-email <E-Mail> --membership <Mitgliedschaft> --label "Claude/Codex" --days 90 --out ~/.config/hege/agent.env
pnpm --filter @hege/web agent-key revoke --actor-email <E-Mail> --key <Kennung>
```

`create-key` schreibt das Geheimnis nur in die Datei `--out` (überschreibt keine vorhandene Datei)
und gibt es nie aus. Die Doku zu angelegten Konten und Schlüsseln (ohne Geheimnis) liegt in Google
Drive.

## Schlüssel tauschen

1. Neuen Schlüssel mit `create-key` in eine neue Datei schreiben und prüfen.
2. Datei nach `~/.config/hege/agent.env` verschieben.
3. Alten Schlüssel mit `revoke` widerrufen.

## Kartenvertretung im eigenen Revier

Ab Migration 0016 kann der Betreiber die Kartenvertretung für einen einzelnen Schlüssel
mit `agent_api_keys.map_delegation` freigeben. Vorgabe für alle bestehenden und neuen
Schlüssel ist `false`. Eine Freigabe gilt längstens bis zum Widerruf oder Ablauf des Schlüssels.
Zum Entziehen das Feld auf `false` setzen. Ein Ersatzschlüssel übernimmt die Freigabe nicht.

Bei `GET` und `PUT /api/v1/revier-map` wählt der optionale Header
`X-Hege-Map-Membership` eine aktive menschliche Mitgliedschaft im selben Revier.
Auch bei einem Plattform-Admin als Ziel gelten ausschließlich die Kartenrechte für dieses
Revier. Ein Ausgeher als Ziel erhält kein Schreibrecht. Ohne Header gelten die bisherigen
Agent-Rechte. Die API protokolliert den Agenten als Handelnden, den Schlüssel und das Ziel.
Es entstehen weder eine menschliche Sitzung noch neue Anmeldedaten. Die allgemeine
Impersonation und Plattformverwaltung bleiben für Agent-Schlüssel gesperrt.

Vor dem ersten Import den Kartenstand lesen. Nur bei leerem Stand mit `revision: null`
und `confirmReplace: false` speichern. Bei Konflikt neu lesen und vergleichen.

## Fachfunktionen im freigegebenen Testrevier

Ab Migration 0017 kann der Betreiber am einzelnen Schlüssel in
`agent_api_keys.delegation_revier_id` dessen ausdrücklich freigegebenes Testrevier
eintragen. Vorgabe ist `NULL`. Zum Entziehen wieder auf `NULL` setzen. Ein Wechsel des
Agent-Kontos in ein anderes Revier überträgt diese Freigabe nicht.

Mit `X-Hege-Revier-Membership` gilt die aktive menschliche Mitgliedschaft im selben
Revier für genau eine Anfrage. Die Auswahl bei `GET /api/v1/me` anhand von
`membership.id` und `activeRevierId` prüfen. Ohne Header ist der Agent wieder selbst tätig.
Bei jedem Aufruf werden Schlüssel, Ablauf, Revier und Ziel geprüft und Handelnder und Ziel
getrennt protokolliert. Die Antwort enthält nur die Mitgliedschaft im gewählten Revier.

Erlaubt sind die fachlichen API-Bereiche für Übersicht, Aktivitäten, Ansitze, Aufgaben,
Kontaktlisten, Dokumente, Fallwild, Ortsbestimmung, Protokolle, Einrichtungen, Meldungen,
Sitzungen, Wetter und die bisher gespeicherten Kartenversionen. Für den aktuellen Kartenstand
und das Speichern gilt weiterhin allein die separate Kartenvertretung. Beide Header dürfen
nicht kombiniert werden. Anmeldung, Benutzerverwaltung, Einladungen und Reviereinrichtung
sind ausgeschlossen. Es wird keine Web- oder App-Sitzung für den Agenten angelegt.
