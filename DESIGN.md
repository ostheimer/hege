# hege · Mobile Karten

Stand 21.12.2026. Abgelesen aus den gemeinsamen [Design-Tokens](packages/tokens/src/index.ts), der [mobilen Farbzuordnung](apps/mobile/lib/theme.ts), [ScreenShell](apps/mobile/components/screen-shell.tsx), [Kartenflächen](apps/mobile/lib/surfaces.ts) und [EntityMap](apps/mobile/components/entity-map.tsx).

Deutsch für Österreich, direkte Ansprache per Du. Die Karte und die Aktionen stehen im Vordergrund. Vorbild für die Bedienung ist Google Maps.

## Farben

| Rolle | Hell | Dunkel |
| --- | --- | --- |
| Hintergrund | #f3efe3 | #0e1c16 |
| Kartenfläche | rgba(252,248,238,0.88) | rgba(28,53,43,0.88) |
| Text | #173328 | #f5f1e7 |
| Nebentext | #5f7167 | #a3b5ab |
| Aktion | #29503f | #9db36f |
| Akzentfläche | #d6e1bf | #3a5a47 |
| Warnung | #866323 | #cdb069 |
| Fehler | #96483d | #d68a7d |

Die Einstellung im Profil hat Vorrang vor dem Systemmodus. Die Karte folgt der gewählten Darstellung. Grün bezeichnet die Reviergrenze, Rot die Ausschlüsse und Orange die ungeprüften Orte.

## Schrift und Abstände

Die Systemschrift verwendet für den Seitenkopf 26/30 Punkte in Stärke 700, kompakt 20/24. Untertitel stehen in 14/20, kompakt 13/18. Hinweise beginnen bei 12 Punkten.

Das Raster nutzt 4, 8, 16, 24, 32 und 48 Punkte. Heute hat 16 Punkte Außenabstand und Abstand zwischen Abschnitten. Kartenflächen verwenden 22 Punkte Radius und 18 Punkte Innenabstand, die Revierkarte 16 Punkte Innenabstand. Der normale Seitenkopf hat 24 Punkte Radius.

## Bedienung

Vollbildkarten füllen die verfügbare Fläche zwischen den sicheren Bildschirmrändern. Kartenbewegungen verwenden die nativen Gesten. Ein Tipp auf eine Gruppe fährt in 300 ms zu ihren Einrichtungen. Symbolschaltflächen haben verständliche Beschriftungen für VoiceOver.
