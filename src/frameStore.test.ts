import { describe, expect, it, vi } from "vitest";
import { FrameStore, loadOrder } from "./frameStore";

type Fake = { id: number; close: () => void };
const settle = async () => { for (let i = 0; i < 400; i++) await Promise.resolve(); };

function make(count: number, radius: number, broken: number[] = []) {
  const closed: number[] = [];
  const load = vi.fn(async (i: number) => {
    if (broken.includes(i)) throw new Error("fehlt");
    return i;
  });
  const decode = async (id: number): Promise<Fake> => ({ id, close: () => closed.push(id) });
  return { store: new FrameStore<number, Fake>({ count, radius, load, decode, retryDelay: 0 }), closed, load };
}

describe("loadOrder", () => {
  it("lädt erst grob, dann fein, und jedes Bild genau einmal", () => {
    const order = loadOrder(233);
    expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: 233 }, (_, i) => i));
    expect(order.slice(0, 3)).toEqual([0, 16, 32]);
  });
});

describe("FrameStore", () => {
  it("liefert null, solange gar nichts geladen ist", () => {
    expect(make(10, 2).store.nearest(3)).toBeNull();
  });

  it("liefert nach dem Laden genau das gewünschte Bild", async () => {
    const { store } = make(40, 3);
    store.start();
    store.focus(20);
    await settle();
    expect(store.nearest(20)?.id).toBe(20);
  });

  it("überspringt fehlende Bilder und nimmt den Nachbarn", async () => {
    const { store } = make(40, 3, [20]);
    store.start();
    store.focus(20);
    await new Promise((r) => setTimeout(r, 30));
    await settle();
    expect([19, 21]).toContain(store.nearest(20)?.id);
  });

  it("zeigt nach einem weiten Sprung weiter das alte Bild, nie nichts", async () => {
    const { store } = make(200, 3);
    store.start();
    store.focus(5);
    await settle();
    store.focus(190);
    expect(store.nearest(190)).not.toBeNull();
    await settle();
    expect(store.nearest(190)?.id).toBe(190);
  });

  it("hält höchstens 2 * radius + 1 entpackte Bilder und gibt die anderen frei", async () => {
    const { store, closed } = make(200, 4);
    store.start();
    for (const i of [0, 50, 100, 150, 199]) {
      store.focus(i);
      await settle();
      expect(store.size).toBeLessThanOrEqual(9);
    }
    expect(closed.length).toBeGreaterThan(0);
  });

  it("gibt beim Wechsel des Formats alles frei und lädt nichts mehr nach", async () => {
    const { store, load } = make(200, 4);
    store.start();
    store.focus(10);
    await settle();
    store.dispose();
    const calls = load.mock.calls.length;
    await settle();
    expect(store.size).toBe(0);
    expect(load.mock.calls.length).toBe(calls);
  });

  it("lädt aufgegebene Bilder nach, sobald das Netz wieder da ist", async () => {
    let online = false;
    const store = new FrameStore<number, Fake>({
      count: 30, radius: 3, retryDelay: 0,
      load: async (i) => { if (!online && i > 0) throw new Error("offline"); return i; },
      decode: async (id) => ({ id, close: () => {} }),
    });
    store.start();
    await new Promise((r) => setTimeout(r, 40));
    expect(store.loaded).toBeLessThan(0.1);
    expect(store.busy).toBe(false);
    online = true;
    store.revive();
    expect(store.busy).toBe(true);
    await new Promise((r) => setTimeout(r, 40));
    expect(store.loaded).toBe(1);
    expect(store.busy).toBe(false);
  });

  it("entpackt nie mehr als vier Bilder gleichzeitig und lässt überholte aus", async () => {
    let running = 0;
    let most = 0;
    const seen: number[] = [];
    const store = new FrameStore<number, Fake>({
      count: 233, radius: 10, retryDelay: 0,
      load: async (i) => i,
      decode: async (id) => {
        most = Math.max(most, ++running);
        await new Promise((r) => setTimeout(r, 2));
        running--;
        seen.push(id);
        return { id, close: () => {} };
      },
    });
    store.start();
    await new Promise((r) => setTimeout(r, 60));
    seen.length = 0;
    for (let i = 20; i <= 232; i++) store.focus(i); // sehr schnelles Wischen
    await new Promise((r) => setTimeout(r, 120));
    expect(most).toBeLessThanOrEqual(4);
    expect(seen.length).toBeLessThan(40);
    expect(store.nearest(232)?.id).toBe(232);
  });

  it("packt in Laufrichtung weiter voraus aus als zurück", async () => {
    const { store } = make(200, 10);
    store.start();
    await settle();
    for (const i of [100, 101, 102]) store.focus(i);
    await settle();
    expect([store.nearest(117)?.id, store.nearest(97)?.id, store.nearest(90)?.id]).toEqual([117, 97, 97]);
    for (const i of [101, 100]) store.focus(i); // umgedreht
    await settle();
    expect([store.nearest(85)?.id, store.nearest(105)?.id]).toEqual([85, 105]);
  });

  it("blendet über eine Lücke gleichmäßig, statt zu springen", async () => {
    const { store } = make(40, 6, [21, 22, 23]);
    store.start();
    store.focus(22);
    await new Promise((r) => setTimeout(r, 30));
    await settle();
    expect(store.around(20)).toMatchObject({ low: { id: 20 }, high: { id: 20 }, mix: 0 });
    expect(store.around(21)).toMatchObject({ low: { id: 20 }, high: { id: 24 }, mix: 0.25 });
    expect(store.around(22.5)).toMatchObject({ low: { id: 20 }, high: { id: 24 }, mix: 0.625 });
    expect(store.around(24.5)).toMatchObject({ low: { id: 24 }, high: { id: 25 }, mix: 0.5 });
  });

  it("blendet nicht zwischen Bildern, die zu weit auseinanderliegen", async () => {
    const { store } = make(200, 2);
    expect(store.around(5)).toBeNull();
    store.start();
    store.focus(5);
    await settle();
    store.focus(190);
    expect(store.around(190)?.mix).toBe(0);
  });

  it("lädt im Standbild-Modus nur die gewünschten Bilder", async () => {
    const load = vi.fn(async (i: number) => i);
    const store = new FrameStore<number, Fake>({
      count: 233, radius: 10, only: [0, 105, 121, 210, 232], load, decode: async (id) => ({ id, close: () => {} }),
    });
    store.start();
    await settle();
    expect(load.mock.calls.map((c) => c[0]).sort((a, b) => a - b)).toEqual([0, 105, 121, 210, 232]);
    expect(store.loaded).toBe(1);
    store.focus(210);
    await settle();
    expect(store.nearest(210)?.id).toBe(210);
  });
});
