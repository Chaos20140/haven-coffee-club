import { afterEach, describe, expect, it, vi } from "vitest";

/** So startet die Seite auf einem Gerät mit dieser Sprache. saved: was beim letzten Besuch gewählt wurde. */
async function visit(device: string, saved: string | null) {
  vi.resetModules();
  vi.stubGlobal("navigator", { language: device, languages: [device] });
  vi.stubGlobal("localStorage", { getItem: () => saved, setItem: () => {} });
  return (await import("./language")).language();
}
afterEach(() => vi.unstubAllGlobals());

describe("language", () => {
  it("beginnt immer auf Französisch, egal wie das Gerät eingestellt ist", async () => {
    for (const device of ["de-DE", "en-GB", "fr-FR", "ja"]) expect(await visit(device, null)).toBe("fr");
  });

  it("behält, was jemand selbst gewählt hat", async () => {
    expect(await visit("fr-FR", "de")).toBe("de");
    expect(await visit("de-DE", "<img>")).toBe("fr");
  });
});
