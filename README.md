# Haven Coffee Club, Vorschau

Rundgang durch ein Café in Paris, das noch im Bau ist: Wer scrollt, geht hinein, sieht die Karte und setzt sich.

**Stand:** Der Rundgang ist fertig gerendert. Preise, Rezepte, Allergene, Adresse und Öffnungszeiten fehlen noch und sind auf der Seite so gekennzeichnet.

## Was Gäste hier tun können

- hineingehen und sich umsehen, die Karte lesen
- eins von drei Getränken wählen, es steht danach auf dem eigenen Tisch
- dem Café auf Instagram folgen oder jemanden einladen
- alles auf Französisch, Englisch oder Deutsch

Texte, Getränke und Preise stehen in `src/content.ts`.

## Intro

Am Eingang läuft das Ende des Werbevideos (stumm, `public/intro`), der Balken zeigt den echten Ladestand. Danach fliegt der Schriftzug zum Leuchtschild. „Überspringen“ und Escape gehen immer. Wer mitten im Laden neu lädt, sieht kein Intro. Bei „Bewegung reduzieren“, im Datensparmodus oder wenn der Browser kein Video startet, steht dort das letzte Bild. Code: `src/intro.ts`.

## Eine Seite, passend für jedes Gerät

| Gerät | Bilder | Bedienung |
|---|---|---|
| PC, Tablet quer | Querformat | scrollen, am Platz mit der Maus ziehen oder mit den Pfeiltasten drehen |
| Handy, Tablet hochkant | Hochformat | wischen, am Platz zur Seite ziehen |

Es wird immer nur das passende Format geladen. Bei „Bewegung reduzieren“ oder Datensparmodus kommen Standbilder statt der Fahrt.

## Entwickeln

```
npm ci
npm run dev
npm test
npm run build
```

Jeder Stand auf `main` wird getestet, gebaut und über GitHub Pages veröffentlicht.

Bilder, Logo und Texte: alle Rechte vorbehalten.

An den Stationen steht die Kamera still. Dort bewegen sich die Leute in kurzen, stummen Videos weiter (`public/leben`, Code: `src/loops.ts` und `live()` in `src/seatView.ts`). Bei „Bewegung reduzieren“ und im Datensparmodus bleibt es beim Bild. Das Getränk auf dem Tisch ist je Sorte ein eigenes gerendertes Bild (`public/becher`), das deckungsgleich auf dem Rundumblick liegt.
