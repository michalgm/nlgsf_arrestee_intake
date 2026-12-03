import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  test: {
    name: "frontend",
    // Tests run in node; ones that need a DOM opt into jsdom with a `// @vitest-environment jsdom` comment.
    environment: "node",
    include: ["src/**/*.test.{js,jsx}"],
  },
  server: {
    // API calls go to the backend dev server (PORT in backend/.env).
    proxy: {
      "^/(submit|forms)": { target: "http://localhost:7000", changeOrigin: true },
    },
  },
});
