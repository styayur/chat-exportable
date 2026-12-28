import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { defineConfig, type Plugin } from "vite";
const {version}=JSON.parse(readFileSync("package.json","utf8"));
import { VitePWA } from "vite-plugin-pwa";

const APP_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: http: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'none'",
  "object-src 'none'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");

function cspPlugin(): Plugin {
  return {
    name: "chat-exportable-csp",
    apply: "build",
    transformIndexHtml() {
      return [
        {
          tag: "meta",
          attrs: { "http-equiv": "Content-Security-Policy", content: APP_CSP },
          injectTo: "head-prepend",
        },
      ];
    },
  };
}

export default defineConfig({
  base: process.env.CE_BETA_PREVIEW === "1" ? "/chat-exportable-beta/" : "/chat-exportable/",
  plugins: [
    {name:"version", transformIndexHtml:html=>html.replace("%CE_VERSION%",version)},
    {
      name: "application-license",
      transformIndexHtml(html) {
        const revision = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
        return html.replaceAll("__SOURCE_REVISION__", revision).replace("__SHORT_REVISION__", revision.slice(0, 12));
      },
      generateBundle() {
        for (const fileName of ["LICENSE", "LICENSES/MIT.txt", "LICENSING.md", "licensing.json"]) {
          this.emitFile({ type: "asset", fileName, source: readFileSync(fileName) });
        }
      },
    },
    cspPlugin(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false,
      includeAssets: [
        "favicon.svg",
        "icons/icon-192.png",
        "icons/icon-512.png",
        "icons/icon-maskable-512.png",
      ],
      manifest: {
        name: "chat-exportable",
        short_name: "chat-exportable",
        description:
          "Local-first reader and exporter for AI conversations. Paste, read, export offline. No account, no upload.",
        lang: "zh-CN",
        dir: "ltr",
        start_url: ".",
        scope: ".",
        display: "standalone",
        background_color: "#e3e8e3",
        theme_color: "#315b50",
        categories: ["productivity", "utilities"],
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          {
            src: "icons/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2,woff,ttf,webmanifest}"],
        manifestTransforms: [
          async (entries) => {
            // Follow static imports from the shell. Lazy diagrams and grammars stay optional.
            const shell = new Set<string>();
            function include(url: string) {
              if (shell.has(url)) return;
              shell.add(url);
              if (!url.endsWith(".js")) return;
              const code = readFileSync("dist/" + url, "utf8");
              for (const match of code.matchAll(/(?:from\s*|import\s*)["']\.\/([^"']+\.js)["']/g)) {
                if (entries.some((e) => e.url === "assets/" + match[1]))
                  include("assets/" + match[1]);
              }
            }
            for (const e of entries)
              if (
                !e.url.startsWith("assets/") ||
                /^assets\/(?:index-|reader[.-]|virtual_pwa-register|workbox-window)/.test(e.url)
              )
                include(e.url);
            const optional = entries
              .filter((e) => !shell.has(e.url))
              .map((e) => e.url)
              .sort();
            const content = JSON.stringify(optional);
            writeFileSync("dist/offline.json", content);
            return {
              manifest: [
                ...entries.filter((e) => shell.has(e.url)),
                {
                  url: "offline.json",
                  revision: createHash("sha256").update(content).digest("hex"),
                  size: content.length,
                },
              ],
              warnings: [],
            };
          },
        ],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && url.pathname.startsWith(new URL("assets/", self.location.href).pathname) && !url.search,
            handler: "CacheFirst",
            // Static hashed assets are identical for prefetch and module requests
            // even when the preview server sends Vary: Origin.
            options: {
              cacheName: process.env.CE_BETA_PREVIEW==="1"?"ce-assets-beta-v1":"ce-assets-v8",
              matchOptions: { ignoreVary: true },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
        navigateFallback: "index.html",
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        maximumFileSizeToCacheInBytes: 24 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ],
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
  },
  build: {
    license: { fileName: "THIRD-PARTY.md" },
    target: "es2022",
    sourcemap: false,
    cssCodeSplit: true,
    chunkSizeWarningLimit: 3000,
  },
});
