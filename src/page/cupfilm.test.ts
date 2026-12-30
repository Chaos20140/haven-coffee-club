/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import { FILMS, nextStep, TAKES } from "./cupfilm";

const namen = (pfade: string[]) => pfade.map((p) => p.split("/").at(-1)!.replace(/\.\w+$/, ""));
const fotos = namen(Object.keys(import.meta.glob("/public/seite/film/*.webp")));
const filme = namen(Object.keys(import.meta.glob("/public/seite/film/*.mp4")));

describe("Becher als Film", () => {
  it("geht vorwärts Schritt für Schritt, zurück in einem Satz", () => {
    expect(nextStep(0, 4)).toBe(1);
    expect(nextStep(3, 4)).toBe(4);
    expect(nextStep(4, 1)).toBe(1);
    expect(nextStep(2, 2)).toBe(2);
  });
  it("hat zu jedem Schritt jedes Getränks ein Foto", () => {
    for (const name of ["leer", ...Object.values(TAKES).flat()]) expect(fotos).toContain(name);
  });
  it("kennt genau die Filme, die es gibt", () => {
    expect([...FILMS].sort()).toEqual(filme.sort());
  });
  it("beginnt bei jedem Getränk mit demselben Eis", () => {
    expect(new Set(Object.values(TAKES).map((t) => t[0])).size).toBe(1);
  });
});
