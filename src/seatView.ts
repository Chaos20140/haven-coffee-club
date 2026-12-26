import type { DrinkId } from "./content";

export type SeatView = {
  /** Stellt das gewählte Getränk auf den Tisch. */
  setCup(id: DrinkId): void;
  /** Zeichnet den Blick. Winkel in Grad, fov vertikal. */
  render(yaw: number, pitch: number, fov: number): void;
  resize(width: number, height: number, pixelRatio: number): void;
};

// Dieselben Blickrichtungen wie render_seat() in blender/render_blockout.py.
/** Platz des Bechers auf dem Tisch, von den Augen aus in Metern: rechts, unten, vorne. */
const CUP = { right: -0.03, down: 0.41, ahead: 0.74, height: 0.16, aspect: 754 / 1061 };
const FACES = [
  ["vorne", 0, 0], ["rechts", 90, 0], ["hinten", 180, 0],
  ["links", -90, 0], ["oben", 0, 90], ["unten", 0, -90],
] as const;

/**
 * Rundumblick am Sitzplatz. Liefert null, wenn das Gerät kein WebGL kann oder Bilder fehlen.
 * onAvailable meldet, wenn das System die Grafik entzieht (false) oder zurückgibt (true).
 */
export async function createSeatView(canvas: HTMLCanvasElement, base: string, onAvailable: (ok: boolean) => void): Promise<SeatView | null> {
  let cleanUp = () => {};
  try {
    const T = await import("three");
    const renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false });
    cleanUp = () => renderer.dispose();
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(42, 1, 0.1, 10);
    camera.rotation.order = "YXZ";
    const loader = new T.TextureLoader();
    await Promise.all(FACES.map(async ([name, yaw, pitch]) => {
      const map = await loader.loadAsync(`${base}seat/${name}.webp`);
      map.colorSpace = T.SRGBColorSpace;
      map.generateMipmaps = false;
      map.minFilter = T.LinearFilter;
      const face = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({ map, toneMapped: false }));
      face.rotation.order = "YXZ";
      face.rotation.set(T.MathUtils.degToRad(pitch), T.MathUtils.degToRad(-yaw), 0);
      face.translateZ(-1);
      scene.add(face);
      renderer.initTexture(map);
    }));
    // Der Becher steht senkrecht in Blickrichtung des Platzes (-90 Grad), darunter ein weicher Schatten.
    const table = new T.Group();
    table.rotation.y = T.MathUtils.degToRad(90);
    scene.add(table);
    const w = CUP.height * CUP.aspect;
    const shade = document.createElement("canvas");
    shade.width = shade.height = 128;
    const pen = shade.getContext("2d")!;
    const soft = pen.createRadialGradient(64, 64, 10, 64, 64, 64);
    soft.addColorStop(0, "rgba(20,4,4,0.75)");
    soft.addColorStop(1, "rgba(20,4,4,0)");
    pen.fillStyle = soft;
    pen.fillRect(0, 0, 128, 128);
    const shadow = new T.Mesh(new T.PlaneGeometry(w * 1.5, w * 1.2), new T.MeshBasicMaterial({ map: new T.CanvasTexture(shade), transparent: true, depthTest: false, toneMapped: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(CUP.right + w * 0.08, -CUP.down, -CUP.ahead);
    shadow.renderOrder = 1;
    const cup = new T.Mesh(new T.PlaneGeometry(w, CUP.height), new T.MeshBasicMaterial({ transparent: true, depthTest: false, toneMapped: false, color: 0xffe9d2 }));
    cup.position.set(CUP.right, -CUP.down + CUP.height / 2, -CUP.ahead);
    cup.renderOrder = 2;
    cup.visible = shadow.visible = false;
    table.add(shadow, cup);
    let wanted: DrinkId | null = null;

    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); onAvailable(false); });
    canvas.addEventListener("webglcontextrestored", () => onAvailable(true));
    return {
      setCup(id) {
        if (id === wanted) return;
        wanted = id;
        void loader.loadAsync(`${base}getraenke/${id}.webp`).then((map) => {
          if (id !== wanted) return map.dispose();
          map.colorSpace = T.SRGBColorSpace;
          cup.material.map?.dispose();
          cup.material.map = map;
          cup.material.needsUpdate = true;
          cup.visible = shadow.visible = true;
          onAvailable(true); // neu zeichnen
        }, () => { wanted = null; });
      },
      render(yaw, pitch, fov) {
        camera.rotation.set(T.MathUtils.degToRad(pitch), T.MathUtils.degToRad(-yaw), 0);
        camera.fov = fov;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      },
      resize(width, height, pixelRatio) {
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
      },
    };
  } catch (error) {
    cleanUp();
    console.warn("Rundumblick nicht verfügbar, es bleibt beim Standbild.", error);
    return null;
  }
}
