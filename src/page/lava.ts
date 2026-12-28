/**
 * Die Lavalampe in Kaffeebraun: weiche Kugeln, die ineinanderlaufen, und unten ein See, aus dem sie aufsteigen.
 * Große Schrift liegt mit im Bild. Zieht eine Kugel darüber, wird die Schrift darin hell und wölbt sich wie unter einer Linse.
 */
import { createShader } from "./shader";

/** Lage und Größe in CSS-Pixeln, tone von 0 (Espresso) bis 1 (Milchkaffee). */
export type Blob = { x: number; y: number; r: number; tone: number };
export const BLOBS = 10;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uSize; uniform float uScale, uTime, uPool, uTextAlpha, uLens;
uniform vec4 uBlobs[${BLOBS}], uTextBox; uniform vec3 uBack; uniform sampler2D uText;
out vec4 color;
const vec3 C0=vec3(42,18,10)/255., C1=vec3(84,42,23)/255., C2=vec3(140,78,45)/255., C3=vec3(196,138,86)/255., C4=vec3(236,205,163)/255., CREAM=vec3(255,247,232)/255.;
vec3 ramp(float t){t=clamp(t,0.,1.)*4.;vec3 c=mix(C0,C1,clamp(t,0.,1.));c=mix(c,C2,clamp(t-1.,0.,1.));c=mix(c,C3,clamp(t-2.,0.,1.));return mix(c,C4,clamp(t-3.,0.,1.));}
void join(inout float d,inout float tone,inout float rad,float e,float t,float r){
  float k=max(18.,min(rad,r)*.62),h=clamp(.5+.5*(d-e)/k,0.,1.);
  d=mix(d,e,h)-k*h*(1.-h);tone=mix(tone,t,h);rad=mix(rad,r,h);
}
void main(){
  vec2 p=vec2(gl_FragCoord.x,uSize.y*uScale-gl_FragCoord.y)/uScale;
  float d=1e5,tone=0.,rad=100.,light=1.; // light: was der weiche Schatten aller Kugeln übrig lässt
  for(int i=0;i<${BLOBS};i++){vec4 b=uBlobs[i];if(b.z<1.)continue;float e=length(p-b.xy)-b.z;light*=1.-.8*exp(-max(e,0.)/(min(b.z,130.)*.3+8.));join(d,tone,rad,e,b.w,b.z);}
  float level=uPool+9.*sin(p.x*.0061+uTime*.55)+6.*sin(p.x*.0127-uTime*.8);
  if(uPool<1e4){light*=1.-.8*exp(-max(level-p.y,0.)/47.);join(d,tone,rad,level-p.y,0.,130.);}
  vec2 g=vec2(dFdx(d),-dFdy(d))*uScale;g/=max(length(g),.35);
  float t=clamp(-d/(rad*.96),0.,1.),edge=1.-t,inside=smoothstep(.75,-.75,d*uScale);
  // Außen: Grund mit weichem Schatten
  vec3 back=uBack*mix(vec3(.93,.83,.70),vec3(1),light);
  // Innen: gewölbt, Licht von links oben, warmer Schein von unten
  vec3 n=normalize(vec3(g*edge,sqrt(max(1.-edge*edge,.0025))));
  vec3 l=vec3(-.4352,-.7253,.5319),h=normalize(l+vec3(0,0,1));
  vec3 blob=ramp(tone+(dot(n,l)*.5+.5-.766)*mix(.52,.34,tone));
  blob+=vec3(1.,.9,.74)*(pow(max(dot(n,h),0.),90.)*.5+pow(max(dot(n,h),0.),14.)*.1)*edge;
  blob+=vec3(.62,.27,.09)*max(dot(n,vec3(.35,.86,.1)),0.)*edge*edge*mix(.5,.12,tone);
  vec2 q=(p-g*edge*edge*uLens*step(d,0.)-uTextBox.xy)/uTextBox.zw;
  float m=0.;
  if(uTextAlpha>0.&&q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.)m=texture(uText,q).a*uTextAlpha;
  vec3 c=mix(mix(back,C0,m),mix(blob,CREAM,m),inside);
  c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;
  color=vec4(c,1);
}`;

/** Große Schrift, die im Bild mitläuft. Die Zeilen stehen auch als echter Text in der Seite, dort nur durchsichtig. */
type Words = { box: HTMLElement; lines: HTMLElement[]; texture: WebGLTexture | null; pad: number; ready: boolean };

export function createLava(canvas: HTMLCanvasElement) {
  const s = createShader(canvas, FRAGMENT, false);
  if (!s) return null;
  const { gl } = s;
  const data = new Float32Array(BLOBS * 4);
  const words: Words[] = [];
  let width = 1;
  let height = 1;
  let scale = 1;
  let ease = 1; // wird kleiner, wenn das Gerät nicht mitkommt

  /** Malt die Zeilen genau dorthin, wo sie in der Seite stehen. */
  function write(w: Words): void {
    const box = w.box.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) return;
    w.pad = Math.ceil(box.height * 0.12);
    const c = document.createElement("canvas");
    const limit = Math.min(scale, 4000 / (box.width + 2 * w.pad));
    c.width = Math.ceil((box.width + 2 * w.pad) * limit);
    c.height = Math.ceil((box.height + 2 * w.pad) * limit);
    const pen = c.getContext("2d")!;
    pen.scale(limit, limit);
    for (const line of w.lines) {
      const r = line.getBoundingClientRect();
      const look = getComputedStyle(line);
      pen.font = `${look.fontWeight} ${look.fontSize} ${look.fontFamily}`;
      if ("letterSpacing" in pen) pen.letterSpacing = look.letterSpacing;
      const text = line.textContent ?? "";
      const size = pen.measureText(text);
      pen.save();
      pen.translate(r.left - box.left + w.pad, r.top - box.top + w.pad + (r.height + size.fontBoundingBoxAscent - size.fontBoundingBoxDescent) / 2);
      pen.scale(size.width > 0 ? r.width / size.width : 1, 1);
      pen.fillText(text, 0, 0);
      pen.restore();
    }
    w.texture ??= gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, w.texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    w.ready = true;
    w.box.classList.add("poured");
  }

  function size(): void {
    // Höchstens 2,4 Millionen Bildpunkte, das schaffen auch Handys flüssig.
    scale = Math.min(devicePixelRatio, 2, Math.sqrt(2.4e6 / (width * height))) * ease;
    s!.resize(Math.round(width * scale), Math.round(height * scale));
  }
  s.onRestore = () => words.forEach((w) => { w.texture = null; write(w); });

  return {
    addWords(box: HTMLElement, lines: HTMLElement[]): number {
      return words.push({ box, lines, texture: null, pad: 0, ready: false }) - 1;
    },
    resize(w: number, h: number): void {
      width = w;
      height = h;
      size();
      words.forEach(write);
    },
    rewrite: () => words.forEach(write),
    /** Zu langsam: gröber rechnen, das sieht man den weichen Kugeln kaum an. */
    slower(): void {
      if (ease < 0.6) return;
      ease *= 0.82;
      size();
    },
    draw(blobs: readonly Blob[], o: { time: number; pool: number; back: readonly number[]; text: number; textAlpha: number; lens: number }): void {
      for (let i = 0; i < BLOBS; i++) {
        const b = blobs[i];
        data.set(b ? [b.x, b.y, b.r, b.tone] : [0, 0, 0, 0], i * 4);
      }
      s.set("uSize", width, height);
      s.set("uScale", canvas.height / height);
      s.set("uTime", o.time);
      s.set("uPool", o.pool < height + 200 ? o.pool : 1e5);
      s.set("uBack", o.back[0]! / 255, o.back[1]! / 255, o.back[2]! / 255);
      s.set("uLens", o.lens);
      s.setAll("uBlobs[0]", data);
      const w = words[o.text];
      if (w?.ready && o.textAlpha > 0) {
        const r = w.box.getBoundingClientRect();
        gl.bindTexture(gl.TEXTURE_2D, w.texture);
        s.set("uTextBox", r.left - w.pad, r.top - w.pad, r.width + 2 * w.pad, r.height + 2 * w.pad);
        s.set("uTextAlpha", o.textAlpha);
      } else s.set("uTextAlpha", 0);
      s.draw();
    },
  };
}
