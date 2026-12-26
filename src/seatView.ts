export type SeatView = {
  /** Zeichnet den Blick. Winkel in Grad, fov vertikal. */
  render(yaw: number, pitch: number, fov: number): void;
  resize(width: number, height: number, pixelRatio: number): void;
};

// Dieselben Blickrichtungen wie render_seat() in blender/render_blockout.py.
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
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); onAvailable(false); });
    canvas.addEventListener("webglcontextrestored", () => onAvailable(true));
    return {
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
