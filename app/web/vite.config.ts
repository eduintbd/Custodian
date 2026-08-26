import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The web app talks to the API under /api. In dev, Vite proxies to the Fastify server.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5175,
    proxy: {
      "/api": {
        target: process.env.API_ORIGIN || "http://localhost:3001",
        changeOrigin: true,
      },
    },
  },
});
