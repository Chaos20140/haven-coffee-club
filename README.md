# Haven Coffee Club, Vorschau

Rundgang durch ein Café in Paris, das noch im Bau ist: Wer scrollt, geht hinein, sieht die Karte und setzt sich.

**Stand:** Der Rundgang ist fertig gerendert. Preise, Rezepte, Allergene, Adresse und Öffnungszeiten fehlen noch und sind auf der Seite so gekennzeichnet.

## Was Gäste hier tun können

- hineingehen und sich umsehen, die Karte lesen
- eins von drei Getränken wählen, es steht danach auf dem eigenen Tisch
- dem Café auf Instagram folgen oder jemanden einladen
- alles auf Französisch, Englisch oder Deutsch

Texte, Getränke und Preise stehen in `src/content.ts`.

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
