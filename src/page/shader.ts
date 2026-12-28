/** Eine Leinwand, die ein einziger Fragment-Shader füllt. Ohne WebGL2 gibt es null, dann bleibt die Seite schlicht. */
export type Shader = ReturnType<typeof createShader>;

const CORNERS = "#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(p,0,1);}";

export function createShader(canvas: HTMLCanvasElement, fragment: string, alpha: boolean) {
  const gl = canvas.getContext("webgl2", { alpha, antialias: false, depth: false, powerPreference: "low-power" });
  if (!gl) return null;
  let program: WebGLProgram | null = null;
  let places = new Map<string, WebGLUniformLocation | null>();

  function build(): boolean {
    const p = gl!.createProgram();
    for (const [type, source] of [[gl!.VERTEX_SHADER, CORNERS], [gl!.FRAGMENT_SHADER, fragment]] as const) {
      const s = gl!.createShader(type);
      if (!s) return false;
      gl!.shaderSource(s, source);
      gl!.compileShader(s);
      gl!.attachShader(p, s);
      if (import.meta.env.DEV && !gl!.getShaderParameter(s, gl!.COMPILE_STATUS)) console.error(gl!.getShaderInfoLog(s));
    }
    gl!.linkProgram(p);
    if (!gl!.getProgramParameter(p, gl!.LINK_STATUS)) return false;
    gl!.useProgram(p);
    gl!.bindVertexArray(gl!.createVertexArray());
    program = p;
    places = new Map();
    return true;
  }
  if (!build()) return null;

  const shader = {
    gl,
    /** Nach einem Verlust der Grafik muss, wer Texturen hat, sie neu hochladen. */
    onRestore: () => {},
    place(name: string): WebGLUniformLocation | null {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(program!, name));
      return places.get(name)!;
    },
    set(name: string, ...v: number[]): void {
      const at = shader.place(name);
      if (v.length === 1) gl.uniform1f(at, v[0]!);
      else if (v.length === 2) gl.uniform2f(at, v[0]!, v[1]!);
      else if (v.length === 3) gl.uniform3f(at, v[0]!, v[1]!, v[2]!);
      else gl.uniform4f(at, v[0]!, v[1]!, v[2]!, v[3]!);
    },
    setAll(name: string, values: Float32Array): void {
      gl.uniform4fv(shader.place(name), values);
    },
    resize(width: number, height: number): void {
      if (canvas.width === width && canvas.height === height) return;
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    },
    draw(): void {
      if (!gl.isContextLost()) gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
  canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
  canvas.addEventListener("webglcontextrestored", () => {
    if (!build()) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    shader.onRestore();
  });
  return shader;
}
