import { basename, extname, join } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// Dev modes (see src/config.js):
//   npm run dev         forms imported straight from backend/forms, hot-reloaded; no backend needed
//   npm run dev:server  `--mode server`: forms loaded from the backend, as in production

const BACKEND = "http://localhost:7000"; // the backend dev server (PORT in backend/.env)
const BACKEND_DIR = join(import.meta.dirname, "..", "backend");
const FORMS_DIR = join(BACKEND_DIR, "forms");

// The form shown by `npm run dev` without ?form=: the file FORM_CONFIG_FILE names, as the backend reads it.
const defaultFormId = (mode) => {
  const file = loadEnv(mode, BACKEND_DIR, ["FORM_CONFIG_FILE"]).FORM_CONFIG_FILE || "default.js";
  return basename(file, extname(file));
};

// Server mode: Vite doesn't see backend forms change. When one does, nodemon restarts the backend; wait until it
// answers again, then reload the page so it fetches the new form.
function reloadOnFormChange() {
  return {
    name: "reload-on-form-change",
    apply: "serve",
    configureServer(server) {
      let pending = null;
      const backendUp = async () => {
        try {
          return (await fetch(`${BACKEND}/forms`)).status < 500;
        } catch {
          return false; // still restarting
        }
      };
      const reloadWhenBackendIsUp = async () => {
        await new Promise((r) => setTimeout(r, 300)); // let nodemon stop the old process first
        for (let i = 0; i < 50 && !(await backendUp()); i++) await new Promise((r) => setTimeout(r, 200));
        server.config.logger.info("form changed: reloading", { timestamp: true });
        server.ws.send({ type: "full-reload" });
      };
      server.watcher.add(FORMS_DIR);
      server.watcher.on("change", (file) => {
        if (!file.startsWith(FORMS_DIR) || pending) return;
        pending = reloadWhenBackendIsUp().finally(() => (pending = null));
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), mode === "server" && reloadOnFormChange()],
  define: {
    "import.meta.env.VITE_DEFAULT_FORM": JSON.stringify(defaultFormId(mode)),
  },
  test: {
    name: "frontend",
    // Tests run in node; ones that need a DOM opt into jsdom with a `// @vitest-environment jsdom` comment.
    environment: "node",
    include: ["src/**/*.test.{js,jsx}"],
  },
  server: {
    proxy: {
      "^/(submit|forms)": { target: BACKEND, changeOrigin: true },
    },
  },
}));
