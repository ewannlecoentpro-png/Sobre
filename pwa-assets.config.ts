import { defineConfig, minimal2023Preset } from "@vite-pwa/assets-generator/config";

export default defineConfig({
  headLinkOptions: { preset: "2023" },
  preset: {
    ...minimal2023Preset,
    // l'icône est déjà pleine page : pas de marge, fond identique pour le maskable et Apple
    transparent: { ...minimal2023Preset.transparent, padding: 0 },
    maskable: { ...minimal2023Preset.maskable, padding: 0, resizeOptions: { background: "#180a15" } },
    apple: { ...minimal2023Preset.apple, padding: 0, resizeOptions: { background: "#180a15" } },
  },
  images: ["public/icon.svg"],
});
