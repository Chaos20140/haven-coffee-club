/** Alle Texte und Getränke an einer Stelle. Preise, Rezepte und Adresse ergänzt das Café. */
export const LANGUAGES = ["fr", "en", "de"] as const;
export type Language = (typeof LANGUAGES)[number];

export const INSTAGRAM = "https://www.instagram.com/haven.coffeeclub/";

export type DrinkId = "matcha" | "sesam" | "latte";
type DrinkText = { taste: string; ingredients: string };
export type AllergenId = "milk" | "sesame";
/** price bleibt leer, solange die echte Karte fehlt. Dann steht dort „folgt“. */
export const DRINKS: { id: DrinkId; name: string; price: string; contains: AllergenId[]; text: Record<Language, DrinkText> }[] = [
  {
    id: "matcha", name: "Iced Matcha", price: "", contains: ["milk"],
    text: {
      fr: { taste: "Végétal, doux, bien frais.", ingredients: "Matcha, lait, glaçons" },
      en: { taste: "Green, mellow, ice cold.", ingredients: "Matcha, milk, ice" },
      de: { taste: "Grün, mild, eiskalt.", ingredients: "Matcha, Milch, Eis" },
    },
  },
  {
    id: "sesam", name: "Black Sesame Latte", price: "", contains: ["milk", "sesame"],
    text: {
      fr: { taste: "Grillé et gourmand.", ingredients: "Espresso, lait, sésame noir, glaçons" },
      en: { taste: "Toasted and nutty.", ingredients: "Espresso, milk, black sesame, ice" },
      de: { taste: "Geröstet und nussig.", ingredients: "Espresso, Milch, schwarzer Sesam, Eis" },
    },
  },
  {
    id: "latte", name: "Iced Latte", price: "", contains: ["milk"],
    text: {
      fr: { taste: "Le classique, version glaçons.", ingredients: "Espresso, lait, glaçons" },
      en: { taste: "The classic, on ice.", ingredients: "Espresso, milk, ice" },
      de: { taste: "Der Klassiker auf Eis.", ingredients: "Espresso, Milch, Eis" },
    },
  },
];

type Texts = {
  page: string; language: string; stations: string;
  nav: [string, string, string, string, string];
  film: string; seat: string;
  /** Kleine Hinweise im Bild, sie verschwinden, sobald man es verstanden hat. */
  enter: string; pickDrink: string; lookAround: string;
  /** Nur für Vorleseprogramme: was gerade zu sehen ist. */
  seen: (scene: 1 | 2 | 3 | 4 | 5, drink: string) => string;
  more: string;
  ingredients: string; allergens: string; price: string; soon: string; take: string; takeNote: string;
  /** Führt durch den Spiegel zur Seite dahinter. */
  through: string;
  calm: string; saving: string; loading: string; skip: string;
};

export const TEXTS: Record<Language, Texts> = {
  fr: {
    page: "Haven Coffee Club, bientôt à Paris", language: "Langue", stations: "Étapes",
    nav: ["Entrée", "Carte", "Boissons", "Table", "Miroirs"],
    film: "Visite du café, de l’entrée jusqu’à votre table", seat: "Vue à 360° depuis votre table. Tournez avec la souris, le doigt ou les flèches gauche et droite.",
    enter: "Entrer", pickDrink: "Choisissez une boisson.", lookAround: "Faites glisser l’image pour regarder autour de vous.",
    seen: (s, d) => ({ 1: "Vous êtes devant l’entrée.", 2: "La carte\u00a0: trois boissons.", 3: "Le comptoir.", 4: `Votre table. Votre ${d} est servi.`, 5: "Les miroirs au fond du café." })[s],
    more: "Toute la carte vous attend plus bas.",
    through: "Continuer à défiler",
    ingredients: "Ingrédients", allergens: "Allergènes", price: "Prix", soon: "à venir", take: "Je prends celui-ci",
    takeNote: "Ce n’est pas une commande. Recettes, allergènes et prix restent à confirmer.",
    calm: "«\u00a0Réduire les animations\u00a0» est activé\u00a0: vous voyez des images fixes.", saving: "L’économie de données est activée\u00a0: vous voyez des images fixes.", loading: "Chargement", skip: "Passer",
  },
  en: {
    page: "Haven Coffee Club, opening soon in Paris", language: "Language", stations: "Stops",
    nav: ["Entrance", "Menu", "Drinks", "Table", "Mirrors"],
    film: "A walk through the café, from the entrance to your table", seat: "360° view from your table. Turn with the mouse, a finger or the left and right arrow keys.",
    enter: "Step inside", pickDrink: "Pick a drink.", lookAround: "Drag the picture to look around.",
    seen: (s, d) => ({ 1: "You are at the entrance.", 2: "The menu with three drinks.", 3: "The counter.", 4: `Your table. Your ${d} is here.`, 5: "The mirrors at the back of the café." })[s],
    more: "You’ll find the full menu further down.",
    through: "Keep scrolling",
    ingredients: "Ingredients", allergens: "Allergens", price: "Price", soon: "to follow", take: "I’ll have this one",
    takeNote: "This is not an order. Recipes, allergens and prices are still to be confirmed.",
    calm: "“Reduce motion” is on, so you see still pictures.", saving: "Data saver is on, so you see still pictures.", loading: "Loading", skip: "Skip",
  },
  de: {
    page: "Haven Coffee Club, bald in Paris", language: "Sprache", stations: "Stationen",
    nav: ["Eingang", "Karte", "Getränke", "Platz", "Spiegel"],
    film: "Rundgang durch das Café, vom Eingang bis zu deinem Platz", seat: "Rundumblick von deinem Platz. Drehen mit Maus, Finger oder den Pfeiltasten links und rechts.",
    enter: "Hineingehen", pickDrink: "Such dir ein Getränk aus.", lookAround: "Zieh das Bild zur Seite und sieh dich um.",
    seen: (s, d) => ({ 1: "Du stehst vor dem Eingang.", 2: "Die Karte mit drei Getränken.", 3: "Die Theke.", 4: `Dein Platz. Dein ${d} steht auf dem Tisch.`, 5: "Die Spiegel hinten im Café." })[s],
    more: "Die ganze Karte findest du weiter unten.",
    through: "Weiter scrollen",
    ingredients: "Zutaten", allergens: "Allergene", price: "Preis", soon: "folgt", take: "Den nehme ich",
    takeNote: "Das ist keine Bestellung. Rezepte, Allergene und Preise bestätigt das Café noch.",
    calm: "„Bewegung reduzieren“ ist an, deshalb siehst du Standbilder.", saving: "Der Datensparmodus ist an, deshalb siehst du Standbilder.", loading: "Lädt", skip: "Überspringen",
  },
};

const ALLERGENS: Record<Language, Record<AllergenId, [name: string, inside: string]> & { contains: string; and: string }> = {
  fr: { milk: ["lait", "du lait"], sesame: ["sésame", "du sésame"], contains: "Contient", and: "et" },
  en: { milk: ["milk", "milk"], sesame: ["sesame", "sesame"], contains: "Contains", and: "and" },
  de: { milk: ["Milch", "Milch"], sesame: ["Sesam", "Sesam"], contains: "Enthält", and: "und" },
};
/** Als Liste: „Milch, Sesam“. */
export function allergens(l: Language, ids: readonly AllergenId[]): string {
  const list = ids.map((id) => ALLERGENS[l][id][0]).join(", ");
  return list.charAt(0).toUpperCase() + list.slice(1);
}
/** Als Satz: „Enthält Milch und Sesam.“ Ohne Allergene bleibt er leer. */
export const contains = (l: Language, ids: readonly AllergenId[]): string =>
  ids.length ? `${ALLERGENS[l].contains} ${ids.map((id) => ALLERGENS[l][id][1]).join(` ${ALLERGENS[l].and} `)}.` : "";

export const isLanguage = (v: unknown): v is Language => LANGUAGES.includes(v as Language);
export const isDrink = (v: unknown): v is DrinkId => DRINKS.some((d) => d.id === v);

/** Das Café liegt in Paris: Wer weder Deutsch noch Englisch eingestellt hat, bekommt Französisch. */
export function pickLanguage(wanted: readonly string[]): Language {
  for (const w of wanted) {
    const short = w.slice(0, 2).toLowerCase();
    if (isLanguage(short)) return short;
  }
  return "fr";
}
