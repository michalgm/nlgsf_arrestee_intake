// Loads a form. Returns { id, version, config, settings: { encryption, captcha }, debugValues?, local? }.
//
// Production, and `npm run dev:server`: from the backend, GET /forms/:id (no id: the server's default form).
// `npm run dev`: imported straight from backend/forms/<id>.js, so editing a form hot-reloads the page with no
// backend involved. Local forms have no encryption or captcha settings, and App doesn't send them anywhere.

export const LOCAL_FORMS = import.meta.env.DEV && import.meta.env.MODE !== "server";

// Lazy: each form's module is only fetched when it's shown.
const localModules = LOCAL_FORMS ? import.meta.glob(["../../backend/forms/*.js", "!**/*.test.js"]) : {};

async function loadLocalForm(id = import.meta.env.VITE_DEFAULT_FORM) {
  const load = localModules[`../../backend/forms/${id}.js`];
  if (!load) {
    const known = Object.keys(localModules).map((p) => p.match(/([^/]+)\.js$/)[1]);
    throw Object.assign(new Error(`There is no form called "${id}" in backend/forms (have: ${known.join(", ")}).`), {
      permanent: true,
    });
  }
  const mod = await load();
  return {
    id,
    version: mod.default.version ?? null,
    config: mod.default,
    settings: { encryption: null, captcha: null },
    debugValues: mod.debugValues,
    local: true,
  };
}

async function loadServerForm(id) {
  const url = id ? `/forms/${encodeURIComponent(id)}` : "/forms";
  let response;
  try {
    response = await fetch(url);
  } catch (e) {
    throw new Error(`Could not reach the server (${e.message})`, { cause: e });
  }
  if (response.status === 404) {
    throw Object.assign(new Error(`There is no form called "${id}". Please check the link.`), { permanent: true });
  }
  if (!response.ok) throw new Error(`Could not load the form (HTTP ${response.status})`);
  return response.json();
}

export const loadForm = LOCAL_FORMS ? loadLocalForm : loadServerForm;

// A local form module changed: its update reaches this module (which imports it), and the simplest correct
// response is a fresh page, which reloads and recompiles the form (prefilled again with ?debug=1).
if (import.meta.hot) import.meta.hot.accept(() => window.location.reload());
