import { describe, expect, it } from "vitest";
import { allergens, contains, DRINKS, isDrink, isLanguage, LANGUAGES, pickLanguage, TEXTS } from "./content";

describe("content", () => {
  it("nimmt die erste passende Sprache des Geräts, sonst Französisch", () => {
    expect(pickLanguage(["de-DE", "en"])).toBe("de");
    expect(pickLanguage(["es-ES", "en-GB"])).toBe("en");
    expect(pickLanguage(["ja"])).toBe("fr");
    expect(pickLanguage([])).toBe("fr");
  });

  it("lässt gespeicherte Werte nur durch, wenn es sie gibt", () => {
    expect(isLanguage("fr")).toBe(true);
    expect(isLanguage("<img>")).toBe(false);
    expect(isDrink("matcha")).toBe(true);
    expect(isDrink("toString")).toBe(false);
    expect(isDrink(null)).toBe(false);
  });

  it("nennt Allergene in jeder Sprache", () => {
    expect(allergens("fr", ["milk", "sesame"])).toBe("Lait, sésame");
    expect(contains("fr", ["milk", "sesame"])).toBe("Contient du lait et du sésame.");
    expect(contains("de", ["milk"])).toBe("Enthält Milch.");
    expect(contains("en", [])).toBe("");
  });

  it("hat in jeder Sprache jeden Text", () => {
    for (const l of LANGUAGES) {
      for (const v of Object.values(TEXTS[l])) expect(typeof v === "function" ? v(1, "x") : [v].flat().join("")).not.toBe("");
      expect(TEXTS[l].seen(4, "Iced Latte")).toContain("Iced Latte");
      expect(TEXTS[l].nav).toHaveLength(5);
      for (const d of DRINKS) for (const v of Object.values(d.text[l])) expect(v).not.toBe("");
    }
  });
});
