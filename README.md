# Arrestee Intake

A small, self-hosted web form for collecting sensitive information, built for jail support and legal
support intake after arrests. It's built for one situation: **the server should never be able to read what people
submit.**

- **Encrypted in the browser.** Submissions are sealed with a public key before they leave the person's device. The
  server stores and forwards ciphertext only; decrypting needs the private key, which never goes on the server.
- **Forms are data, not code.** Each form is a plain config file: its pages, fields, conditions ("show this only if
  that is checked") and validation rules. Adding or changing a form needs no frontend rebuild.
- **Bot protection without tracking.** An optional, invisible proof-of-work captcha ([Cap](https://trycap.dev)) that
  you host yourself. No third-party scripts, cookies or analytics.
- **Simple storage.** Each submission is saved as a JSON file, and/or a notification email is sent.

## How it works

```
browser                                   server
───────                                   ──────
GET /forms/intake  ────────────────────▶  form config + settings (public key, captcha endpoint)
fill in the form (validated as you go)
on Submit: solve the captcha,
seal the answers with the public key
POST /submit  ─────────────────────────▶  verify captcha, check the envelope,
                                          save a JSON file, send a notification
◀────────────────────────────────────────  success message
```

Later, someone with the private key decrypts the saved files offline (`backend/scripts/decode.mjs`).

With encryption off (for testing, or forms that aren't sensitive), the server also re-checks every submission
against the form's rules, so a hand-made request can't store arbitrary data.

## Repository layout

| Path                 | What                                                                                    |
| -------------------- | --------------------------------------------------------------------------------------- |
| `frontend/`          | The web app (React, MUI, Vite). Loads a form from the server and renders it.            |
| `backend/`           | Express server: serves forms and the built frontend, receives submissions.              |
| `backend/forms/`     | Form configs, one module per form.                                                      |
| `backend/scripts/`   | Key generation and decryption.                                                          |
| `packages/formality` | `@memoryhole/formality`, the form library: configs → validation, conditions and MUI UI. |

It's an npm workspace: run `npm install` once at the root.

## Development

Requires Node 22+.

```sh
npm install
npm run dev          # frontend only, on http://localhost:5173: forms imported from backend/forms
npm run dev:server   # backend on :7000 + frontend: forms loaded from the backend, as in production
```

**`npm run dev`** is for working on forms and the UI. The browser imports `backend/forms/<id>.js` directly, so
editing a form reloads the page at once, and no backend runs. Nothing is encrypted or sent: Submit shows the
form's success message and logs the data to the browser console. It shows the form `FORM_CONFIG_FILE` names (read
from `backend/.env`, default `default.js`); `?form=<file name>` shows another file from `backend/forms/`.

**`npm run dev:server`** runs the real flow: encryption, captcha, `/submit`, and the server's checks. It needs
`backend/.env` (`cp backend/.env.example backend/.env`, then see Configuration) with `PORT=7000`, since Vite proxies
`/forms` and `/submit` there. Editing a form restarts the backend, and the page reloads once it's back up.

Useful URL flags in the browser:

| Flag                            | Effect                                                                                                             |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `?form=<file name>`             | Show another form from `backend/forms/` (`npm run dev` only: the server serves one form).                          |
| `?debug=1`                      | Prefill the form's `debugValues` (always in `npm run dev`; from the server only when `ENABLE_DEBUG_VALUES` is on). |
| `?nosubmit=1`                   | Go through submitting without sending anything (`dev:server`).                                                     |
| `?theme=dark`, `?theme=light`   | Override the light or dark theme (the default follows the browser or system setting).                              |
| `?showcase`, `?showcase=single` | A demo form using every formality feature, as a wizard or a single page.                                           |

Other commands, all from the root:

```sh
npm test               # all tests (formality, frontend, backend)
npm run lint
npm run format         # Prettier, 120 columns
npm run check          # lint + tests + build: run before committing
npm run build          # build the frontend into frontend/dist
```

## Configuration

The backend reads `backend/.env`. (See `backend/.env.example` for example values)

### Server and forms

| Variable              | Default            | Meaning                                                                                                                                                         |
| --------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                | `3000`             | Port to listen on.                                                                                                                                              |
| `NODE_ENV`            |                    | `development` shows full error messages and turns on `ENABLE_DEBUG_VALUES` by default.                                                                          |
| `ENABLE_DEBUG_VALUES` | on in development  | Serve forms' `debugValues` for `?debug=1`. Safe in production only if they're made-up test data.                                                                |
| `FORM_CONFIG_FILE`    | `default.js`       | The form to serve: a file in `backend/forms/` (or an absolute path). It can be a symlink: the form's id, recorded in every submission, is the real file's name. |
| `PUBLIC_DIR`          | `../frontend/dist` | Built frontend to serve, relative to `backend/`.                                                                                                                |

### Encryption

| Variable                | Meaning                                                                       |
| ----------------------- | ----------------------------------------------------------------------------- |
| `ENABLE_ENCRYPTION`     | Seal submissions in the browser. **Turn this on in production.** Default off. |
| `PUBLIC_ENCRYPTION_KEY` | Base64 public key (required when encryption is on). See below.                |

### Captcha

| Variable             | Meaning                                                                                                                           |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `ENABLE_CAPTCHA`     | Require an invisible Cap captcha on submit. Default off.                                                                          |
| `CAPTCHA_ENDPOINT`   | Your Cap site URL, `https://<cap host>/<site key>/` (its `…/siteverify` URL works too).                                           |
| `CAPTCHA_SECRET_KEY` | The site's secret key, used by the server to verify tokens.                                                                       |
| `CAPTCHA_ASSETS_URL` | Where browsers download the solver (e.g. `https://<cap host>/assets/`). Unset: jsDelivr's CDN, which sees visitors' IP addresses. |

### Where submissions go

| Variable                                    | Meaning                                                                                                     |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `ENABLE_FILE`                               | Save each submission as a JSON file.                                                                        |
| `DATA_PATH`                                 | Folder for those files. Default `backend/data/`.                                                            |
| `ENABLE_EMAIL`                              | Send a notification email per submission, via a local SMTP server on `127.0.0.1:1025` (Proton Mail Bridge). |
| `EMAILS`                                    | Recipients.                                                                                                 |
| `FROM_NAME`, `FROM_EMAIL`                   | Sender.                                                                                                     |
| `PROTONMAIL_LOGIN`, `PROTONMAIL_PW`         | SMTP credentials.                                                                                           |
| `NOTIFICATION_SUBJECT`, `NOTIFICATION_HTML` | Email subject and text.                                                                                     |
| `ENABLE_FORMAT_EMAIL_DATA`                  | Include the submitted answers in the email. Only possible with encryption off.                              |
| `SUCCESS_TITLE`, `SUCCESS_MESSAGE`          | Thank-you text for forms that don't define their own `success`.                                             |

**Either ENABLE_FILE or ENABLE_EMAIL must be true**

## Encryption keys

Generate a key pair on a trusted machine:

```sh
npm run generate-key -w backend
```

Put the **public** key in `PUBLIC_ENCRYPTION_KEY` on the server. Keep the **private** key off the server, somewhere
only the people who handle submissions can reach it.

To read a saved submission:

```sh
cd backend
PRIVATE_KEY=<private key> node scripts/decode.mjs path/to/submission.json
```

Each saved file records the `keyId` it was sealed for, so after rotating keys you can tell which private key opens
which file.

## Forms

A form is a module in `backend/forms/` that default-exports a plain-data config and may export `debugValues`:

```js
export default {
  version: 1,
  title: "Arrestee Form",
  intro: ["What this form is for, and who sees it."],
  success: { title: "Thank you!", message: "We'll be in touch." }, // returned only after a successful submit
  pages: [
    {
      title: "About you",
      sections: [
        {
          fields: {
            name: { required: true },
            email: { format: "email" },
            phone_number: {},
            has_lawyer: { type: "boolean", label: "I have a lawyer" },
            lawyer_name: { showIf: "has_lawyer", required: true },
          },
        },
      ],
    },
  ],
  rules: [{ requireOneOf: ["email", "phone_number"], message: "Please give an email or a phone number" }],
};
```

Serve it by setting `FORM_CONFIG_FILE` to its file name, or by pointing the `default.js` symlink at it (the
server serves one form, and `npm run dev` can show any of them with `?form=<file name>`). The full format (field types, conditions in
[JSON Logic](https://jsonlogic.com), checks, layout options) is documented in
[packages/formality/README.md](packages/formality/README.md); `packages/formality/src/demo/showcaseConfig.js` uses
every feature.

Bump `version` when you change a form: every submission records the form id and version it came from.

## Deployment

The production server runs the backend under [pm2](https://pm2.keymetrics.io), behind a reverse proxy that handles
HTTPS. To deploy the latest code on the server:

```sh
./update.sh   # git pull, npm install, build the frontend, restart pm2
```

pm2's settings (app name, port, `NODE_ENV=production`) are in `backend/ecosystem.config.cjs`.

The server sends a strict Content Security Policy: scripts only from itself (inline scripts only with a per-response
nonce), and network requests only to itself and, when the captcha is on, the Cap server.

Before going live, check that:

- `ENABLE_ENCRYPTION` and `ENABLE_CAPTCHA` are on, and the private key is not on the server;
- `DATA_PATH` points somewhere that's backed up and only readable by the server's user;
- `NODE_ENV=production` (no internal error details in responses), and `ENABLE_DEBUG_VALUES` is off unless you mean to
  test on the live site.
