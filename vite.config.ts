import { defineConfig, type Plugin } from "vite";

const csp =
  "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' blob: data:; media-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'";

// GitHub Pages kann keine eigenen Header senden, deshalb steht die Regel zusätzlich in der fertigen Seite.
const cspInPage: Plugin = {
  name: "csp-in-page",
  apply: "build",
  transformIndexHtml: () => [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: csp }, injectTo: "head-prepend" }],
};

// Dieselben Regeln braucht später auch das echte Hosting. frame-ancestors wirkt nur als Header.
const headers = {
  "Content-Security-Policy": `${csp}; frame-ancestors 'self' http://localhost:*`,
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

export default defineConfig({
  base: "./",
  plugins: [cspInPage],
  build: { target: "es2022", modulePreload: { polyfill: false } },
  preview: { port: 4280, strictPort: true, headers },
});
