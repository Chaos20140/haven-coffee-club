/**
 * Inhalte der Seite hinter dem Spiegel: oben, was in jeder Sprache gleich ist, darunter die Texte (Französisch, Englisch, Deutsch).
 * Alles mit „Beispiel“ ersetzt das Café durch echte Angaben.
 */
import type { AllergenId, DrinkId, Language } from "../content";

export type PartId = "espresso" | "crema" | "milk" | "fineFoam" | "milkFoam" | "filter" | "matcha" | "ice" | "sesameMilk" | "coldBrew";
export type ItemId = "espresso" | "flatWhite" | "cappuccino" | "filter" | "matchaLatte" | "icedMatcha" | "icedLatte" | "sesameLatte" | "coldBrew";
export type GroupId = "coffee" | "matcha" | "ice";
export type StepId = "ice" | "milk" | "sesameMilk" | "matcha" | "espresso" | "ready";

/** cup: Bild in public/seite/becher. layers: was drin ist und auf welcher Höhe es steht (0 Boden, 1 Oberkante). */
export type MenuItem = { id: ItemId; price: number; contains: AllergenId[]; cup: string; layers: [PartId, number][] };
export const MENU: { id: GroupId; items: MenuItem[] }[] = [
  {
    id: "coffee",
    items: [
      { id: "espresso", price: 2.8, contains: [], cup: "karte-espresso", layers: [["espresso", 0.09], ["crema", 0.235]] },
      { id: "flatWhite", price: 4.4, contains: ["milk"], cup: "karte-flatwhite", layers: [["espresso", 0.1], ["milk", 0.48], ["fineFoam", 0.835]] },
      { id: "cappuccino", price: 4.2, contains: ["milk"], cup: "karte-cappuccino", layers: [["espresso", 0.09], ["milk", 0.45], ["milkFoam", 0.86]] },
      { id: "filter", price: 3.6, contains: [], cup: "karte-filter", layers: [["filter", 0.5]] },
    ],
  },
  {
    id: "matcha",
    items: [
      { id: "matchaLatte", price: 4.9, contains: ["milk"], cup: "karte-matcha", layers: [["matcha", 0.12], ["milk", 0.48], ["milkFoam", 0.845]] },
      { id: "icedMatcha", price: 5.2, contains: ["milk"], cup: "m74", layers: [["milk", 0.25], ["matcha", 0.74], ["ice", 1.07]] },
    ],
  },
  {
    id: "ice",
    items: [
      { id: "icedLatte", price: 4.9, contains: ["milk"], cup: "l74", layers: [["milk", 0.25], ["espresso", 0.74], ["ice", 1.07]] },
      { id: "sesameLatte", price: 5.4, contains: ["milk", "sesame"], cup: "s74", layers: [["sesameMilk", 0.25], ["espresso", 0.74], ["ice", 1.07]] },
      { id: "coldBrew", price: 4.6, contains: [], cup: "karte-coldbrew", layers: [["coldBrew", 0.5], ["ice", 1.07]] },
    ],
  },
];

/** Der Becher, der sich füllt. */
export const POUR: Record<DrinkId, { short: string; ground: string; ball: number; steps: StepId[] }> = {
  matcha: { short: "Iced Matcha", ground: "#fdf3da", ball: 0.93, steps: ["ice", "milk", "matcha", "ready"] },
  sesam: { short: "Black Sesame", ground: "#faecda", ball: 0.86, steps: ["ice", "sesameMilk", "espresso", "ready"] },
  latte: { short: "Iced Latte", ground: "#fdeed4", ball: 0.9, steps: ["ice", "milk", "espresso", "ready"] },
};

/** Montag zuerst, volle Stunden, Beispiel. */
export type Hours = readonly [from: number, until: number];
export const HOURS: readonly Hours[] = [[8, 20], [8, 20], [8, 20], [8, 20], [8, 20], [9, 20], [9, 19]];

/** Fasst Tage mit gleichen Zeiten zusammen: erster Tag, letzter Tag, Zeiten. */
export function weekOf(hours: readonly Hours[]): [first: number, last: number, Hours][] {
  const out: [number, number, Hours][] = [];
  hours.forEach((h, day) => {
    const before = out.at(-1);
    if (before && before[2][0] === h[0] && before[2][1] === h[1]) before[1] = day;
    else out.push([day, day, h]);
  });
  return out;
}

/** Wie spät es im Café ist und ob es laut Beispielzeiten offen wäre. */
export function parisNow(date: Date): { day: number; hour: number; minute: number; open: boolean; until: number } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(date).map((p) => [p.type, p.value]));
  const day = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(parts.weekday ?? "");
  const [from, until] = HOURS[day] ?? [0, 0];
  const hour = Number(parts.hour);
  return { day, hour, minute: Number(parts.minute), open: hour >= from && hour < until, until };
}

/** Erst zur Eröffnung auf true: Vorher steht nirgends, dass gerade offen ist, und die Zeiten bleiben als Beispiel gekennzeichnet. */
export const OPENED: boolean = false;
export const MAPS = "https://www.google.com/maps/search/?api=1&query=Haven%20Coffee%20Club%20Paris";

const LOCALES: Record<Language, string> = { fr: "fr-FR", en: "en-GB", de: "de-DE" };
export const euros = (l: Language, price: number): string => new Intl.NumberFormat(LOCALES[l], { style: "currency", currency: "EUR" }).format(price);

type Five = [string, string, string, string, string];
type Three = [string, string, string];
type PageTexts = {
  nav: { label: string; home: string; open: string; close: string; tour: string; menu: string; visit: string; reviews: string };
  hello: [string, string]; lead: string; toMenu: string; toVisit: string;
  ask: string; drink: string; filling: (drink: string) => string; steps: Record<StepId, [title: string, line: string]>;
  menu: string; menuHint: string; menuNote: string;
  groups: Record<GroupId, string>; items: Record<ItemId, [name: string, what: string]>; parts: Record<PartId, string>;
  plan: string; credit: string; where: string; route: string; loadMap: string; mapTitle: string; visitNote: string;
  days: [...Five, string, string]; hours: (from: number, until: number) => string; fromTo: (first: string, last: string) => string;
  allHours: string; time: (hour: number, minute: number) => string; now: (time: string) => string; soon: string; openUntil: (hour: number) => string; closed: string;
  howWas: string; noRating: string; rating: Five; star: (n: number, text: string) => string; afterRating: string;
  voices: Three; guest: (n: number) => string; example: string;
  bye: string; address: string; opening: string; hoursFollow: string; maps: string; site: string; contact: string; mail: string;
  legal: string; imprint: string; privacy: string; back: string;
  imprintRows: [string, string][]; privacyRows: [string, string][];
};

const GITHUB = "GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, ";
/** Englische Uhrzeit: 8 am, 8 pm. */
const pm = (hour: number) => `${hour % 12 || 12} ${hour < 12 ? "am" : "pm"}`;
const two = (n: number) => String(n).padStart(2, "0");

export const PAGE: Record<Language, PageTexts> = {
  fr: {
    nav: { label: "Navigation", home: "Haven, retour au début", open: "Menu", close: "Fermer", tour: "Visite", menu: "La carte", visit: "Venir", reviews: "Avis" },
    hello: ["Ravis de", "vous voir."], lead: "Du café, du matcha et une place pour vous. Bientôt à Paris.", toMenu: "Voir la carte", toVisit: "Nous trouver",
    ask: "Et pour vous\u00a0?", drink: "Boisson", filling: (d) => `Un gobelet de ${d} qui se remplit au fil du défilement`,
    steps: {
      ice: ["Glaçons", "D’abord dans le gobelet."], milk: ["Lait", "Froid, versé sur les glaçons."], sesameMilk: ["Lait au sésame", "Au sésame grillé."],
      matcha: ["Matcha", "Il coule doucement dans le lait."], espresso: ["Espresso", "Il coule doucement dans le lait."], ready: ["Prêt", "Le couvercle, et c’est parti."],
    },
    menu: "La carte", menuHint: "Le gobelet vous montre ce qu’il y a dedans.", menuNote: "Carte d’exemple. Le café complétera les boissons, les prix et les allergènes.",
    groups: { coffee: "Cafés", matcha: "Matcha", ice: "Glacés" },
    items: {
      espresso: ["Espresso", "Court et intense"], flatWhite: ["Flat White", "Double espresso, peu de mousse"], cappuccino: ["Cappuccino", "Avec beaucoup de mousse"],
      filter: ["Café filtre", "Torréfaction claire, préparé à la minute"], matchaLatte: ["Matcha Latte", "Chaud et tout doux"], icedMatcha: ["Iced Matcha", "Végétal, doux, bien frais"],
      icedLatte: ["Iced Latte", "Le classique, version glaçons"], sesameLatte: ["Black Sesame Latte", "Grillé et gourmand"], coldBrew: ["Cold Brew", "Infusé toute une nuit"],
    },
    parts: { espresso: "Espresso", crema: "Crema", milk: "Lait", fineFoam: "Mousse fine", milkFoam: "Mousse de lait", filter: "Café filtre", matcha: "Matcha", ice: "Glaçons", sesameMilk: "Lait au sésame", coldBrew: "Cold Brew" },
    plan: "Plan de Paris avec la Seine", credit: "© Contributeurs OpenStreetMap", where: "Paris. L’adresse exacte arrive bientôt, le point sur le plan est un exemple.",
    route: "Itinéraire", loadMap: "Charger Google Maps", mapTitle: "Carte Google", visitNote: "Horaires donnés à titre d’exemple. Google n’apprend votre visite que si vous chargez la carte.",
    days: ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"], hours: (a, b) => `${a}\u00a0h à ${b}\u00a0h`, fromTo: (a, b) => `Du ${a.toLowerCase()} au ${b.toLowerCase()}`,
    allHours: "Voir tous les horaires", time: (h, m) => `${h}\u00a0h\u00a0${two(m)}`, now: (t) => `À Paris, il est ${t}`, soon: ". Ouverture prochainement.", openUntil: (h) => `, ouvert jusqu’à ${h}\u00a0h.`, closed: ", fermé pour le moment.",
    howWas: "Alors, ce café\u00a0?", noRating: "Aucun avis pour l’instant. Nous n’avons pas encore ouvert.", rating: ["Pas mon jour", "Moyen", "Bien", "Très bien", "Mon nouveau QG"],
    star: (n, text) => `${n} sur 5\u00a0: ${text}`, afterRating: "Après l’ouverture, un clic ici vous mènera directement sur Google.",
    voices: [
      "Ici, vous lirez plus tard un vrai avis Google. Voilà à quoi ressemble un avis court.",
      "Et voilà un avis plus long. Il peut compter trois ou quatre phrases, la place s’adapte. Nous ne raccourcissons rien et nous n’inventons rien.",
      "Les nouveaux avis s’ajouteront d’eux-mêmes dès que le café aura ouvert.",
    ],
    guest: (n) => `Nom du client ${n}`, example: "Exemple pour Google",
    bye: "À tout de suite chez Haven.", address: "Paris, adresse à venir", opening: "Ouverture prochainement", hoursFollow: "Horaires à venir", maps: "Ouvrir dans Google Maps",
    site: "Le site", contact: "Contact", mail: "E-mail à venir", legal: "Informations légales", imprint: "Mentions légales", privacy: "Confidentialité", back: "Retour à l’entrée",
    imprintRows: [
      ["Dénomination", "à compléter par le café"], ["Forme juridique et capital", "à venir"], ["Siège social", "à venir"], ["RCS", "à venir"], ["Numéro de TVA", "à venir"],
      ["Directeur de la publication", "à venir"], ["Téléphone et e-mail", "à venir"], ["Médiation de la consommation", "à venir"], ["Hébergeur", `${GITHUB}États-Unis`],
    ],
    privacyRows: [
      ["En bref", "Pas de publicité, pas de suivi, pas de cookies. Les polices, les images et les vidéos viennent de notre propre serveur."],
      ["Sur votre appareil", "Votre langue, la boisson choisie et l’endroit où vous étiez restent dans votre navigateur. Nous ne les voyons pas."],
      ["Carte Google", "Elle ne se charge que si vous appuyez sur le bouton. Google reçoit alors votre adresse IP."],
      ["Avis Google", "Nous les affichons sous forme de texte. Rien de vous n’est transmis à Google."],
      ["Hébergement", "GitHub enregistre l’adresse IP des visiteurs pour des raisons de sécurité."],
      ["Vos droits", "Accès, suppression et réclamation. Les coordonnées suivront avec les informations du café."],
    ],
  },
  en: {
    nav: { label: "Main", home: "Haven, back to the start", open: "Menu", close: "Close", tour: "Tour", menu: "Our menu", visit: "Visit", reviews: "Reviews" },
    hello: ["Good to", "see you."], lead: "Coffee, matcha and a seat for you. Opening soon in Paris.", toMenu: "See our menu", toVisit: "Find us",
    ask: "What are you having?", drink: "Drink", filling: (d) => `A cup of ${d} that fills up as you scroll`,
    steps: {
      ice: ["Ice", "First into the cup."], milk: ["Milk", "Cold, straight over the ice."], sesameMilk: ["Sesame milk", "With toasted sesame."],
      matcha: ["Matcha", "Sinks slowly into the milk."], espresso: ["Espresso", "Sinks slowly into the milk."], ready: ["Ready", "Lid on, off you go."],
    },
    menu: "Our menu", menuHint: "The cup shows you what’s inside.", menuNote: "Sample menu. The café will add its drinks, prices and allergens.",
    groups: { coffee: "Coffee", matcha: "Matcha", ice: "On ice" },
    items: {
      espresso: ["Espresso", "Short and strong"], flatWhite: ["Flat White", "Double espresso, little foam"], cappuccino: ["Cappuccino", "With plenty of foam"],
      filter: ["Filter coffee", "Light roast, freshly brewed"], matchaLatte: ["Matcha Latte", "Warm and smooth"], icedMatcha: ["Iced Matcha", "Green, mellow, ice cold"],
      icedLatte: ["Iced Latte", "The classic, on ice"], sesameLatte: ["Black Sesame Latte", "Toasted and nutty"], coldBrew: ["Cold Brew", "Steeped overnight"],
    },
    parts: { espresso: "Espresso", crema: "Crema", milk: "Milk", fineFoam: "Fine foam", milkFoam: "Milk foam", filter: "Filter coffee", matcha: "Matcha", ice: "Ice", sesameMilk: "Sesame milk", coldBrew: "Cold Brew" },
    plan: "Map of Paris with the Seine", credit: "© OpenStreetMap contributors", where: "Paris. The exact address is coming soon, the pin on the map is an example.",
    route: "Get directions", loadMap: "Load Google Maps", mapTitle: "Google map", visitNote: "Opening hours are examples. Google only learns about you once you load the map.",
    days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], hours: (a, b) => `${pm(a)} to ${pm(b)}`, fromTo: (a, b) => `${a} to ${b}`,
    allHours: "See all opening hours", time: (h, m) => `${h % 12 || 12}:${two(m)} ${h < 12 ? "am" : "pm"}`, now: (t) => `It’s ${t} in Paris`, soon: ". We’re opening soon.", openUntil: (h) => `, and we’re open until ${pm(h)}.`, closed: ", and we’re closed right now.",
    howWas: "How was your coffee?", noRating: "No rating yet. We haven’t even opened.", rating: ["Not my day", "Okay", "Good", "Very good", "My new go-to café"],
    star: (n, text) => `${n} out of 5: ${text}`, afterRating: "Once we’re open, this tap takes you straight to Google.",
    voices: [
      "A real Google review will go here later. This is what a short one looks like.",
      "And this is what a longer one looks like. Three or four sentences are fine, the space simply grows. We don’t cut anything and we don’t make anything up.",
      "New reviews will appear by themselves once the café is open.",
    ],
    guest: (n) => `Guest name ${n}`, example: "Example for Google",
    bye: "See you soon at Haven.", address: "Paris, address to follow", opening: "Opening soon", hoursFollow: "Hours to follow", maps: "Open in Google Maps",
    site: "This site", contact: "Contact", mail: "Email to follow", legal: "Legal", imprint: "Legal notice", privacy: "Privacy", back: "Back to the entrance",
    imprintRows: [
      ["Company", "to be added by the café"], ["Legal form and capital", "to follow"], ["Registered address", "to follow"], ["Company register (RCS)", "to follow"], ["VAT number", "to follow"],
      ["Responsible for the content", "to follow"], ["Phone and email", "to follow"], ["Consumer mediation", "to follow"], ["Hosting", `${GITHUB}USA`],
    ],
    privacyRows: [
      ["In short", "No ads, no tracking, no cookies. Fonts, pictures and videos come from our own server."],
      ["On your device", "Your language, the drink you picked and the place you were at stay in your browser. We don’t see them."],
      ["Google map", "It only loads when you tap the button. Google then receives your IP address."],
      ["Google reviews", "We show them as text. Nothing about you goes to Google."],
      ["Hosting", "GitHub stores visitors’ IP addresses for security reasons."],
      ["Your rights", "Access, deletion and complaint. Contact details will follow with the café’s company details."],
    ],
  },
  de: {
    nav: { label: "Seite", home: "Haven, zum Anfang", open: "Menü", close: "Schließen", tour: "Rundgang", menu: "Speisekarte", visit: "Besuch", reviews: "Bewertungen" },
    hello: ["Schön, dass", "du da bist."], lead: "Kaffee, Matcha und ein Platz für dich. Bald in Paris.", toMenu: "Speisekarte ansehen", toVisit: "So findest du uns",
    ask: "Was trinkst du heute?", drink: "Getränk", filling: (d) => `Ein Becher ${d}, der sich beim Scrollen füllt`,
    steps: {
      ice: ["Eis", "Kommt zuerst in den Becher."], milk: ["Milch", "Kalt, direkt aufs Eis."], sesameMilk: ["Sesammilch", "Mit geröstetem Sesam."],
      matcha: ["Matcha", "Läuft langsam in die Milch."], espresso: ["Espresso", "Läuft langsam in die Milch."], ready: ["Fertig", "Deckel drauf, los geht’s."],
    },
    menu: "Speisekarte", menuHint: "Der Becher zeigt dir, was drin ist.", menuNote: "Beispielkarte. Getränke, Preise und Allergene trägt das Café noch ein.",
    groups: { coffee: "Kaffee", matcha: "Matcha", ice: "Auf Eis" },
    items: {
      espresso: ["Espresso", "Kurz und kräftig"], flatWhite: ["Flat White", "Doppelter Espresso, wenig Schaum"], cappuccino: ["Cappuccino", "Mit viel Schaum"],
      filter: ["Filterkaffee", "Hell geröstet, frisch gebrüht"], matchaLatte: ["Matcha Latte", "Warm und weich"], icedMatcha: ["Iced Matcha", "Grün, mild, eiskalt"],
      icedLatte: ["Iced Latte", "Der Klassiker auf Eis"], sesameLatte: ["Black Sesame Latte", "Geröstet und nussig"], coldBrew: ["Cold Brew", "Über Nacht gezogen"],
    },
    parts: { espresso: "Espresso", crema: "Crema", milk: "Milch", fineFoam: "Feiner Schaum", milkFoam: "Milchschaum", filter: "Filterkaffee", matcha: "Matcha", ice: "Eis", sesameMilk: "Sesammilch", coldBrew: "Cold Brew" },
    plan: "Stadtplan von Paris mit der Seine", credit: "© OpenStreetMap-Mitwirkende", where: "Paris. Die genaue Adresse folgt, der Punkt auf der Karte ist ein Beispiel.",
    route: "Route planen", loadMap: "Google-Karte laden", mapTitle: "Google-Karte", visitNote: "Öffnungszeiten sind Beispiele. Google erfährt erst von dir, wenn du die Karte lädst.",
    days: ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"], hours: (a, b) => `${a} bis ${b} Uhr`, fromTo: (a, b) => `${a} bis ${b}`,
    allHours: "Alle Zeiten zeigen", time: (h, m) => `${two(h)}:${two(m)} Uhr`, now: (t) => `In Paris ist es ${t}`, soon: ". Wir eröffnen bald.", openUntil: (h) => `, offen bis ${h} Uhr.`, closed: ", gerade geschlossen.",
    howWas: "Wie war dein Kaffee?", noRating: "Noch keine Bewertung. Wir öffnen ja erst.", rating: ["Nicht mein Tag", "Geht so", "Gut", "Sehr gut", "Mein neues Stammcafé"],
    star: (n, text) => `${n} von 5: ${text}`, afterRating: "Nach der Eröffnung bringt dich dieser Tipp direkt zu Google.",
    voices: [
      "Hier steht später eine echte Bewertung von Google. So sieht eine kurze aus.",
      "Und so sieht eine längere aus. Sie darf ruhig drei oder vier Sätze haben, der Platz wächst einfach mit. Wir kürzen nichts und erfinden nichts dazu.",
      "Neue Bewertungen kommen von selbst dazu, sobald das Café geöffnet hat.",
    ],
    guest: (n) => `Name des Gasts ${n}`, example: "Beispiel für Google",
    bye: "Bis gleich im Haven.", address: "Paris, Adresse folgt", opening: "Wir eröffnen bald", hoursFollow: "Öffnungszeiten folgen", maps: "In Google Maps öffnen",
    site: "Seite", contact: "Kontakt", mail: "E-Mail folgt", legal: "Rechtliches", imprint: "Impressum", privacy: "Datenschutz", back: "Zurück zum Eingang",
    imprintRows: [
      ["Firma", "folgt vom Café"], ["Rechtsform und Kapital", "folgt"], ["Anschrift", "folgt"], ["Handelsregister (RCS)", "folgt"], ["Umsatzsteuer-Nummer", "folgt"],
      ["Verantwortlich für den Inhalt", "folgt"], ["Telefon und E-Mail", "folgt"], ["Verbraucher-Schlichtung", "folgt"], ["Hosting", `${GITHUB}USA`],
    ],
    privacyRows: [
      ["Kurz gesagt", "Keine Werbung, kein Tracking, keine Cookies. Schriften, Bilder und Videos kommen vom eigenen Server."],
      ["Auf deinem Gerät", "Deine Sprache, dein gewähltes Getränk und die Stelle, an der du warst, merkt sich nur dein Browser. Wir sehen das nicht."],
      ["Google-Karte", "Sie lädt erst, wenn du auf den Knopf tippst. Dann erfährt Google deine IP-Adresse."],
      ["Google-Bewertungen", "Wir zeigen sie als Text. Dafür geht nichts von dir an Google."],
      ["Hosting", "GitHub speichert die IP-Adresse der Besucher aus Sicherheitsgründen."],
      ["Deine Rechte", "Auskunft, Löschung und Beschwerde. Die Kontaktdaten folgen mit den Firmendaten des Cafés."],
    ],
  },
};
