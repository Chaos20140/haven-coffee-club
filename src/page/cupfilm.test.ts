/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import { nextStep, TAKES } from "./cupfilm";

const fotos = Object.keys(import.meta.glob("/public/seite/film/*.webp")).map((p) => p.split("/").at(-1)!.replace(".webp", ""));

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
  it("beginnt bei jedem Getränk mit demselben Eis", () => {
    expect(new Set(Object.values(TAKES).map((t) => t[0])).size).toBe(1);
  });
});
