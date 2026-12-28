type Child = Node | string;

/** Baut ein Element. Zeichenketten werden zu Text, nie zu HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  e.append(...children);
  return e;
}

export function button(className: string, onClick: () => void, ...children: Child[]): HTMLButtonElement {
  const b = el("button", className, ...children);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}

/** Link nach draußen, ohne dass die andere Seite erfährt, woher man kommt. */
export function outside(className: string, href: string, ...children: Child[]): HTMLAnchorElement {
  const a = el("a", className, ...children);
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}

export function image(src: string, alt = "", className = ""): HTMLImageElement {
  const i = el("img", className);
  i.src = src;
  i.alt = alt;
  i.decoding = "async";
  i.draggable = false;
  return i;
}

/** Pfeil nach unten. */
export function arrow(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const line = document.createElementNS(ns, "path");
  line.setAttribute("d", "M5 9l7 7 7-7");
  svg.append(line);
  return svg;
}
