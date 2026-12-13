import react from "@vitejs/plugin-react";
import { join } from "node:path";
import { defineConfig, loadEnv, type Connect, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { createApi } from "./server/api.ts";

/** Branche le backend (server/api.ts) sur le serveur de dev et sur `vite preview`. */
function sobreApi(env: Record<string, string>): Plugin {
  const middleware = (): Connect.NextHandleFunction => {
    const handle = createApi({
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      dataDir: join(import.meta.dirname, ".data"),
      publicUrl: env.PUBLIC_URL,
    });
    return (req, res, next) => {
      handle(req, res).then((done) => done || next(), next);
    };
  };
  return {
    name: "sobre-api",
    configureServer: (server) => void server.middlewares.use(middleware()),
    configurePreviewServer: (server) => void server.middlewares.use(middleware()),
  };
}

// L'app est servie à la racine du domaine par le backend (server/index.ts en production).
export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: [
    sobreApi(loadEnv(mode, import.meta.dirname, "")),
    react(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "script-defer",
      includeAssets: ["favicon.ico", "icon.svg", "apple-touch-icon-180x180.png"],
      manifest: {
        id: "./",
        name: "Sobre",
        short_name: "Sobre",
        description: "Tes vidéos YouTube, sans le bruit. Ni miniature, ni Short, ni fil infini.",
        lang: "fr",
        start_url: "./",
        scope: "./",
        display: "standalone",
        orientation: "any",
        background_color: "#180a15",
        theme_color: "#180a15",
        categories: ["entertainment", "productivity"],
        icons: [
          { src: "pwa-64x64.png", sizes: "64x64", type: "image/png" },
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          { src: "maskable-icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // l'app (HTML, JS, CSS, police, icônes) est disponible hors ligne ; l'API YouTube jamais mise en cache
        globPatterns: ["**/*.{js,css,html,woff2,png,svg,ico}"],
        navigateFallback: "index.html",
        navigateFallbackDenylist: [/^\/api\//], // la connexion Google doit atteindre le serveur
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
  ],
  server: { port: 5173, host: "localhost" },
  build: {
    target: "es2022",
    cssCodeSplit: false,
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/react")) return "react";
        },
      },
    },
  },
}));
