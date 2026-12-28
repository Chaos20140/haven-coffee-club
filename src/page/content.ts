/**
 * Texte der Seite hinter dem Spiegel. Entwurf 3 zeigt sie nur auf Deutsch, Französisch und Englisch folgen nach der Freigabe.
 * Alles mit „Beispiel“ ersetzt das Café durch echte Angaben.
 */
import type { DrinkId } from "../content";

/** cup: Bild in public/seite/becher. layers: was drin ist und auf welcher Höhe es steht (0 Boden, 1 Oberkante). */
export type MenuItem = { name: string; what: string; price: string; allergens: string; cup: string; layers: [name: string, level: number][] };
export const MENU: { group: string; items: MenuItem[] }[] = [
  {
    group: "Kaffee",
    items: [
      { name: "Espresso", what: "Kurz und kräftig", price: "2,80", allergens: "", cup: "karte-espresso", layers: [["Espresso", 0.09], ["Crema", 0.235]] },
      { name: "Flat White", what: "Doppelter Espresso, wenig Schaum", price: "4,40", allergens: "Milch", cup: "karte-flatwhite", layers: [["Espresso", 0.1], ["Milch", 0.48], ["Feiner Schaum", 0.835]] },
      { name: "Cappuccino", what: "Mit viel Schaum", price: "4,20", allergens: "Milch", cup: "karte-cappuccino", layers: [["Espresso", 0.09], ["Milch", 0.45], ["Milchschaum", 0.86]] },
      { name: "Filterkaffee", what: "Hell geröstet, frisch gebrüht", price: "3,60", allergens: "", cup: "karte-filter", layers: [["Filterkaffee", 0.5]] },
    ],
  },
  {
    group: "Matcha",
    items: [
      { name: "Matcha Latte", what: "Warm und weich", price: "4,90", allergens: "Milch", cup: "karte-matcha", layers: [["Matcha", 0.12], ["Milch", 0.48], ["Milchschaum", 0.845]] },
      { name: "Iced Matcha", what: "Grün, mild, eiskalt", price: "5,20", allergens: "Milch", cup: "m74", layers: [["Milch", 0.25], ["Matcha", 0.74], ["Eis", 1.07]] },
    ],
  },
  {
    group: "Auf Eis",
    items: [
      { name: "Iced Latte", what: "Der Klassiker auf Eis", price: "4,90", allergens: "Milch", cup: "l74", layers: [["Milch", 0.25], ["Espresso", 0.74], ["Eis", 1.07]] },
      { name: "Black Sesame Latte", what: "Geröstet und nussig", price: "5,40", allergens: "Milch, Sesam", cup: "s74", layers: [["Sesammilch", 0.25], ["Espresso", 0.74], ["Eis", 1.07]] },
      { name: "Cold Brew", what: "Über Nacht gezogen", price: "4,60", allergens: "", cup: "karte-coldbrew", layers: [["Cold Brew", 0.5], ["Eis", 1.07]] },
    ],
  },
];

/** Was neben dem Becher steht, während er sich füllt. */
export const POUR: Record<DrinkId, { short: string; ground: string; ball: number; steps: [string, string][] }> = {
  matcha: { short: "Iced Matcha", ground: "#fdf3da", ball: 0.93, steps: [["Eis", "Kommt zuerst in den Becher."], ["Milch", "Kalt, direkt aufs Eis."], ["Matcha", "Läuft langsam in die Milch."], ["Fertig", "Deckel drauf, los geht’s."]] },
  sesam: { short: "Black Sesame", ground: "#faecda", ball: 0.86, steps: [["Eis", "Kommt zuerst in den Becher."], ["Sesammilch", "Mit geröstetem Sesam."], ["Espresso", "Läuft langsam in die Milch."], ["Fertig", "Deckel drauf, los geht’s."]] },
  latte: { short: "Iced Latte", ground: "#fdeed4", ball: 0.9, steps: [["Eis", "Kommt zuerst in den Becher."], ["Milch", "Kalt, direkt aufs Eis."], ["Espresso", "Läuft langsam in die Milch."], ["Fertig", "Deckel drauf, los geht’s."]] },
};

/** Montag zuerst, volle Stunden, Beispiel. */
export const HOURS: readonly (readonly [number, number])[] = [[8, 20], [8, 20], [8, 20], [8, 20], [8, 20], [9, 20], [9, 19]];
export const DAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

/** Wie spät es im Café ist und ob es laut Beispielzeiten offen wäre. */
export function parisNow(date: Date): { day: number; clock: string; open: boolean; until: number } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(date).map((p) => [p.type, p.value]));
  const day = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(parts.weekday ?? "");
  const [from, until] = HOURS[day] ?? [0, 0];
  const hour = Number(parts.hour);
  return { day, clock: `${parts.hour}:${parts.minute}`, open: hour >= from && hour < until, until };
}

/** Erst zur Eröffnung auf true: Vorher steht nirgends, dass gerade offen ist, und die Zeiten bleiben als Beispiel gekennzeichnet. */
export const OPENED: boolean = false;
export const MAPS = "https://www.google.com/maps/search/?api=1&query=Haven%20Coffee%20Club%20Paris";
export const RATING = ["Nicht mein Tag", "Geht so", "Gut", "Sehr gut", "Mein neues Stammcafé"];
export const REVIEWS = [
  "Hier steht später eine echte Bewertung von Google. So sieht eine kurze aus.",
  "Und so sieht eine längere aus. Sie darf ruhig drei oder vier Sätze haben, der Platz wächst einfach mit. Wir kürzen nichts und erfinden nichts dazu.",
  "Neue Bewertungen kommen von selbst dazu, sobald das Café geöffnet hat.",
];
export const IMPRINT: [string, string][] = [
  ["Firma", "folgt vom Café"], ["Rechtsform und Kapital", "folgt"], ["Anschrift", "folgt"], ["Handelsregister (RCS)", "folgt"], ["Umsatzsteuer-Nummer", "folgt"],
  ["Verantwortlich für den Inhalt", "folgt"], ["Telefon und E-Mail", "folgt"], ["Verbraucher-Schlichtung", "folgt"], ["Hosting", "GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, USA"],
];
export const PRIVACY: [string, string][] = [
  ["Kurz gesagt", "Keine Werbung, kein Tracking, keine Cookies. Schriften, Bilder und Videos kommen vom eigenen Server."],
  ["Auf deinem Gerät", "Dein gewähltes Getränk und die Stelle, an der du warst, merkt sich nur dein Browser. Wir sehen das nicht."],
  ["Google-Karte", "Sie lädt erst, wenn du auf den Knopf tippst. Dann erfährt Google deine IP-Adresse."],
  ["Google-Bewertungen", "Wir zeigen sie als Text. Dafür geht nichts von dir an Google."],
  ["Hosting", "GitHub speichert die IP-Adresse der Besucher aus Sicherheitsgründen."],
  ["Deine Rechte", "Auskunft, Löschung und Beschwerde. Die Kontaktdaten folgen mit den Firmendaten des Cafés."],
];
