// Loads a form at runtime from the backend: GET /forms/:id (no id: the server's default form).
// Returns { id, version, config, settings: { encryption, captcha }, debugValues? }. In dev the Vite proxy
// forwards /forms to the backend, which reloads (nodemon) when a form file changes.
export async function loadForm(id) {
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
