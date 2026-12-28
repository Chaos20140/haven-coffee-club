/** Die aktuelle Sprache. Alles, was über say() oder onLanguage() beschriftet wird, wechselt beim Umschalten von selbst mit. */
import { isLanguage, pickLanguage, type Language } from "./content";
import { remember } from "./remember";

const saved = remember.get("sprache");
let current: Language = isLanguage(saved) ? saved : pickLanguage(navigator.languages ?? []);
const fills: (() => void)[] = [];

export const language = (): Language => current;

/** Läuft sofort und nach jedem Wechsel. */
export function onLanguage(fill: () => void): void {
  fill();
  fills.push(fill);
}

/** Beschriftet ein Element in der aktuellen Sprache. */
export function say<E extends HTMLElement>(e: E, text: () => string): E {
  onLanguage(() => { e.textContent = text(); });
  return e;
}

export function speak(next: Language): void {
  current = next;
  remember.set("sprache", next);
  for (const fill of fills) fill();
}
