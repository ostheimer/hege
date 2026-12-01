# Abschlussprotokoll Reviereinrichtungen auf dem iPhone (#208)

Stand: 01.12.2026. Fasst die Hardware-Abnahme aus #208, die Speicherabnahme aus PR #225 und die Auslieferung zusammen.

## Hardware-Abnahme am 28.09.2026

Auf Andreas' iPhone 16 Pro (Preview-Build `27d8c6d6-4d0e-48cd-8b6c-a0392fe1152b`, Runtime 1.0.1) gegen die Production-API geprüft und im Issue dokumentiert:

- Kamera: neues Foto aufgenommen, hochgeladen und nach erneutem Öffnen wieder angezeigt.
- Echter GPS-Sensor: Standort übernommen, Position plausibel auf der Karte.
- Kompass: Ausrichtung übernommen und nach erneutem Öffnen erhalten.
- Speichern mit Erfolgsfeedback, Wechsel in den Bestand.
- Danach wurde die überarbeitete Hochstanddarstellung mit Blickfeld und Wind sichtbar bestätigt.

Der App-Speicher des iPhones bestätigt die geladenen OTA-Pakete vom 28.09.2026 (19:15) und 29.09.2026 (16:42).

## Speicherabnahme (PR #225)

- 04.10.2026: Fenster, Notizen und Arbeiten über die native App im iOS-Simulator gespeichert, erneut geöffnet und gegen PostgreSQL gegengeprüft; siehe [Hochstand speichern](./2026-10-04-hochstand-speichern.md).
- Fehler behoben: Bei offener Tastatur speichert der erste Tap auf „Speichern“ die Notiz.
- 01.12.2026: PR #225 auf aktuellen `main` gebracht und als `f4a82a6` gemergt. Typecheck, Unit-Tests (Mobile 220, Web 349) und Playwright-API-Abnahme (3/3) grün. Production-Deploy `dpl_G3jF9o52awfv1rwBtYB2i9G5gPcQ`, Release Check und Release-Smoke gegen https://hege.app grün.

## Auslieferung auf das iPhone

- 01.12.2026: OTA-Update auf Kanal `preview` veröffentlicht (Gruppe `2e42c2f3-d3f3-47c4-93dd-75cf65b260a6`, Runtime 1.0.1, Commit `f4a82a6`). Der Kanal `preview` ist der Kanal des installierten Builds; für `production` existiert kein iOS-Build.
- Der automatische App-Start über `devicectl` wurde abgelehnt, weil das iPhone gesperrt war. Die Übernahme des Updates ist erst bestätigt, wenn die App entsperrt geöffnet wurde und unter „Über hege“ den Stand `1.0 · f4a82a6 · 01.12.2026` zeigt (Update wird beim ersten Öffnen geladen und beim nächsten Start aktiv).

## Testdaten

- Lokale Testeinrichtungen aus Simulator und Playwright sind bereinigt bzw. lagen in verworfenen Datenbanken.
- Der Production-Testdatensatz der Hardware-Abnahme vom 28.09.2026 samt Foto ist noch nicht entfernt. Die API bietet keinen Löschweg für Einrichtungen; für die gezielte Löschung sind lesender und schreibender Zugriff auf die Production-Datenbank (Neon) und den Foto-Speicher (R2) nötig. Stand und weiteres Vorgehen stehen in #208.
