import nodemailer from "nodemailer";
import fs from "fs/promises";
import { join } from "path";
import crypto from "node:crypto";
import { keyId } from "./encryption.js";
import startCase from "lodash.startcase";
import { CAPTCHA_VERIFY_URL, ENABLE_CAPTCHA, ENABLE_ENCRYPTION, parseBoolean } from "./settings.js";

const {
  EMAILS,
  FROM_NAME,
  FROM_EMAIL,
  NOTIFICATION_SUBJECT = "New Form Submission",
  NOTIFICATION_HTML = "A new form entry was completed.",
  // Fallbacks for forms without their own `success` text.
  SUCCESS_TITLE = "Thank you for submitting your information!",
  SUCCESS_MESSAGE = "Your information has been securely received.",
} = process.env;
const ENABLE_EMAIL = parseBoolean(process.env.ENABLE_EMAIL);
const ENABLE_FILE = parseBoolean(process.env.ENABLE_FILE);
const ENABLE_FORMAT_EMAIL_DATA = parseBoolean(process.env.ENABLE_FORMAT_EMAIL_DATA);

if (!ENABLE_EMAIL && !ENABLE_FILE) {
  throw new Error("At least one of ENABLE_EMAIL or ENABLE_FILE must be true");
}

if (ENABLE_ENCRYPTION && ENABLE_FORMAT_EMAIL_DATA) {
  throw new Error("ENABLE_FORMAT_EMAIL_DATA cannot be true when ENABLE_ENCRYPTION is enabled");
}

const DATA_PATH = process.env.DATA_PATH || join(import.meta.dirname, "../data/");

await fs.mkdir(DATA_PATH, { recursive: true, mode: 0o700 });

const transporter = nodemailer.createTransport({
  host: "127.0.0.1",
  port: 1025,
  secure: false, // True for 465, false for other ports
  auth: {
    user: process.env.PROTONMAIL_LOGIN,
    pass: process.env.PROTONMAIL_PW,
  },
  tls: {
    rejectUnauthorized: false,
  },
});

const escapeMap = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const formatEmail = (data) => {
  if (data.cipherText) {
    return "";
  }
  const escapeHtml = (str) => String(str).replace(/[&<>"']/g, (char) => escapeMap[char]);

  const borderColor = "#999999";
  const rows = Object.entries(data)
    .map(
      ([key, value]) => `
        <tr>
          <td style="padding: 8px; border-bottom: 1px solid ${borderColor}; white-space: nowrap; vertical-align: top;">
            <b>${startCase(key)}</b>
          </td>
          <td style="padding: 8px; border-bottom: 1px solid ${borderColor}; width: 100%; max-width: 0; overflow-wrap: break-word;">
            ${escapeHtml(value)}
          </td>
        </tr>`,
    )
    .join("");

  return `
    <br/><br/>
    <table style="width:100%; max-width: 600px; border-collapse:collapse; border: 1px solid ${borderColor};">
      ${rows}
    </table>`;
};

async function send_email(data) {
  if (!ENABLE_EMAIL) return;
  const html = `${NOTIFICATION_HTML} ${ENABLE_FORMAT_EMAIL_DATA ? formatEmail(data) : ""}`;
  try {
    const info = await transporter.sendMail({
      from: { name: FROM_NAME, address: FROM_EMAIL },
      to: EMAILS, // List of receivers
      subject: NOTIFICATION_SUBJECT, // Subject line
      html,
    });
    console.log("Message sent: %s", info.messageId);
  } catch (error) {
    console.error(new Error(`Error sending email: ${error.message}`, { cause: error }));
  }
}

const captcha = async (token) => {
  if (!ENABLE_CAPTCHA) return;
  const secret = process.env.CAPTCHA_SECRET_KEY;

  let verify, body;
  try {
    verify = await fetch(CAPTCHA_VERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret, response: token }),
      signal: AbortSignal.timeout(5000),
    });
    body = await verify.json();
    // console.log("Captcha verification response:", body);
  } catch (e) {
    const error = new Error(`Captcha validation failed (${e.message})`, { cause: e });
    error.status = 503;
    throw error;
  }
  const { success, error = "Unknown error" } = body;
  if (!success) {
    const status = verify.status >= 400 && verify.status < 500 ? 400 : 503;
    const err = new Error(`Captcha validation failed (${error})`);
    err.status = status;
    throw err;
  }
};

const validateData = (envelope) => {
  try {
    const { version, keyId: envelopeKeyId, cipherText } = envelope;
    if (version !== 1) {
      throw new Error("Invalid envelope version");
    }
    if (envelopeKeyId !== keyId) {
      throw new Error("Invalid key ID");
    }
    const cipherTextIsValid =
      cipherText &&
      typeof cipherText === "string" &&
      /^[A-Za-z0-9+/]+={0,2}$/.test(cipherText) &&
      cipherText.length % 4 === 0;

    const decoded = cipherTextIsValid && Buffer.from(cipherText, "base64");
    const decodedIsValid = decoded?.length > 48 && decoded?.toString("base64") === cipherText;

    if (!decodedIsValid) {
      throw new Error("Invalid ciphertext");
    }
    return { version, keyId: envelopeKeyId, cipherText };
  } catch (error) {
    error.status = 400; // Bad Request
    throw error;
  }
};

const write_file = async (data) => {
  if (!ENABLE_FILE) return;
  const filename = `${new Date().toJSON()}-${crypto.randomUUID()}`;
  const temp_path = join(DATA_PATH, "." + filename + ".partial");

  const json_data = JSON.stringify(data);
  await fs.writeFile(temp_path, json_data, { mode: 0o600, flag: "wx" });
  const destination_path = join(DATA_PATH, filename + ".json");
  try {
    await fs.rename(temp_path, destination_path);
  } catch (error) {
    await fs.unlink(temp_path).catch(() => {});
    throw error;
  }
  console.log(`Data saved to file: ${destination_path}`);
};

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

// Unencrypted submissions are checked against the form, with the same rules the browser applies: only the
// form's fields, none that the form hides for these values, no empty values, and every field valid. The browser
// only ever sends exactly that (visibleData), so anything else is a broken or hand-made request. Error messages
// name fields, never values. (Encrypted submissions can't be checked here: the server can't read them.)
export const checkSubmission = (compiled, data) => {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw badRequest("Invalid data");
  const unknown = Object.keys(data).filter((k) => !Object.hasOwn(compiled.fields, k));
  if (unknown.length) throw badRequest(`Unknown fields: ${unknown.join(", ")}`);
  const extra = Object.keys(data).filter((k) => !Object.hasOwn(compiled.visibleData(data), k));
  if (extra.length) throw badRequest(`Unexpected fields (hidden or empty): ${extra.join(", ")}`);
  const errors = Object.entries(compiled.validate(data));
  if (errors.length) throw badRequest(`Invalid fields: ${errors.map(([k, msg]) => `${k} (${msg})`).join(", ")}`);
  return data;
};

const checkFormVersion = (version) => {
  if (version !== null && !Number.isInteger(version)) throw badRequest("Invalid form version");
  return version;
};

// Every saved record says which form (and form version) it came from. Encrypted records also carry both inside
// the sealed payload; the outer copy is for routing and for knowing which config to decode against.
export const createFormSubmit = (form) => async (req, res, next) => {
  const { formId, formVersion: rawVersion = null, envelope, data, token } = req.body ?? {};
  try {
    // The page names the form it was loaded with: if the server now serves another, answers meant for the old
    // form mustn't be stored or checked as the new one.
    if (formId !== form.id) throw badRequest("This form has changed. Please reload the page and try again.");
    const formVersion = checkFormVersion(rawVersion);
    const success = form.config?.success ?? {};
    const record = ENABLE_ENCRYPTION
      ? { formId, formVersion, ...validateData(envelope) }
      : { formId, formVersion, submittedAt: new Date().toISOString(), data: checkSubmission(form.compiled, data) };
    await captcha(token);
    await write_file(record);
    res.send({ title: success.title ?? SUCCESS_TITLE, message: success.message ?? SUCCESS_MESSAGE });
    await send_email(ENABLE_ENCRYPTION ? record : record.data);
  } catch (error) {
    next(error);
  }
};
