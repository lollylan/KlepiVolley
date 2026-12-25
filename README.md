# Klepi Volley

**Spielen: <https://lollylan.github.io/KlepiVolley/>**

Volleyball in der Hausarztpraxis nach dem Vorbild von Blobby Volley: zwei Klepis, ein Ball, ein Fieberthermometer als Netz.
Statische Seite für GitHub Pages: keine Installation, kein Server, kein Build-Schritt, keine Cookies, nichts von fremden Servern.

## Spielen

- **Computer:** Praktikant, Assistenzarzt oder Chefarzt
- **Zu zweit** an einem Gerät: Tastatur, Gamepads oder Tablet
- **Zwei Geräte:** Einladungslink verschicken, Antwortcode zurückbekommen, einfügen

| | Links | Rechts |
|---|---|---|
| Laufen | A, D | Pfeil links, rechts |
| Springen (halten: höher) | W | Pfeil hoch |

Allein gehen beide Tastenhälften, dazu die Leertaste. Gamepad: Stick oder Steuerkreuz und eine beliebige Haupttaste.
Zu zweit gehört ein einzelnes Gamepad dem rechten Spieler, bei zwei Gamepads bekommt jeder eins. Pause: Esc, P oder Start.
Auf Handy und Tablet erscheinen Tasten auf dem Bildschirm, am besten im Querformat.

Höchstens drei Berührungen, der Ball darf an die Wände, Sieg mit zwei Punkten Vorsprung. Je länger der Ballwechsel, desto höher das Fieber.

## Zwei Geräte

Die Browser verbinden sich direkt (WebRTC). Ohne Haken bei „Auch über das Internet“ wird kein fremder Dienst gefragt, dann müssen beide im selben Netz sein.
Mit Haken fragt der Browser den STUN-Server von Nextcloud nach der eigenen Internetadresse, sie steht dann in der Einladung. Hinter strengen Firewalls klappt das nicht immer.
Der Gastgeber rechnet das Spiel, der Gast sieht seine eigenen Bewegungen trotzdem sofort.

## Veröffentlichen

GitHub Pages liefert den Branch `main` direkt aus: <https://lollylan.github.io/KlepiVolley/>. Nach jedem Push ist die Seite nach etwa einer Minute aktuell.

Lokal ausprobieren (ein Doppelklick auf `index.html` reicht nicht, Browser blockieren das):

```powershell
python -m http.server 8430
```

Dann <http://localhost:8430> öffnen.

## Aufbau

| Datei | Inhalt |
|---|---|
| `src/simulation.js` | Regeln und Physik, ohne Grafik; Sprunghöhe, Tempo und Netzhöhe stehen oben |
| `src/ai.js` | Computergegner; Stärke je Stufe in `LEVELS` |
| `src/looks.js` | Farben, Räume, Bälle |
| `src/view.js` | 3D-Darstellung |
| `src/main.js` | Menü, Ablauf, Anzeige |
| `src/online.js` | Verbindung zweier Geräte |
| `src/audio.js`, `src/input.js` | Ton, Steuerung |

Prüfen (nur zum Entwickeln, braucht Node): `node --test`

## Impressum

Siehe [impressum.html](https://lollylan.github.io/KlepiVolley/impressum.html). Ein Projekt von [Asklaion](https://www.asklaion.de).

## Lizenz

[MIT](LICENSE). Mitgelieferte fremde Teile (Three.js, Schriften) behalten ihre eigenen Lizenzen, siehe [CREDITS.md](CREDITS.md).
