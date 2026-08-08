import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Freebuff requires HMR to remain disabled for managed previews.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    hmr: false,
  },
});
