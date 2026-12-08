# Revierkarte auf der Startseite (#209)

Datum: 08.12.2026 · Gerät: iOS-Simulator iPhone 17 Pro · App: Debug-Build gegen lokale API
(`next dev`, lokale Postgres/PostGIS) · Benutzer: `revieradmin` (lokaler Seed).

Testdaten nur lokal: eine erfundene Reviergrenze („Lokale Testgrenze #209“) und ein zweites
Revier „Testrevier ohne Karte (#209 lokal)“ für den Revierwechsel. Nichts davon liegt auf
Production.

## Geprüft

| Fall | Ergebnis | Bild |
| --- | --- | --- |
| Vorher: große Symbole überdecken die Karte | Ausgangslage | `3-ist-grosse-symbole.jpg` |
| Gesamtansicht: kleine halbtransparente Punkte, Gruppen als Zahl, nichts berührt sich | ok | `3-entwurf-marker-uebersicht.jpg` |
| Zahl antippen zoomt hinein, Gruppe teilt sich, keine Standardnadeln | ok | `3-entwurf-marker-gruppe-gezoomt.jpg` |
| Ganz nah: Symbol der Einrichtung | ok | `3-entwurf-marker-nah.jpg` |
| Keine Reviergrenze hinterlegt: Hinweis, Karte zeigt nur Einrichtungen | ok | `1-entwurf-ohne-grenze.jpg` |
| Reviergrenze lädt nicht: Hinweis und „Erneut versuchen“, danach Grenze sichtbar | ok | `2-entwurf-ladefehler.jpg` |
| Revierwechsel über Profil: Karte zeigt sofort das neue Revier samt passendem Hinweis | ok | `4-revierwechsel-testrevier.jpg` |
| Pull-to-Refresh lädt die Karte neu | ok | – |

Bekanntes Simulatorproblem #218 trat bei diesen Läufen nicht auf.

## Bilder

![Vorher](2026-12-08-revierkarte-startseite/3-ist-grosse-symbole.jpg)
![Gesamtansicht](2026-12-08-revierkarte-startseite/3-entwurf-marker-uebersicht.jpg)
![Gruppe gezoomt](2026-12-08-revierkarte-startseite/3-entwurf-marker-gruppe-gezoomt.jpg)
![Nah](2026-12-08-revierkarte-startseite/3-entwurf-marker-nah.jpg)
![Ohne Grenze](2026-12-08-revierkarte-startseite/1-entwurf-ohne-grenze.jpg)
![Ladefehler](2026-12-08-revierkarte-startseite/2-entwurf-ladefehler.jpg)
![Revierwechsel](2026-12-08-revierkarte-startseite/4-revierwechsel-testrevier.jpg)
