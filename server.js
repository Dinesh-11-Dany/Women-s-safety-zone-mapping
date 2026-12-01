const express = require("express");
const nodemailer = require("nodemailer");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const path = require("path");
const os = require("os");
const fs = require("fs");
const zlib = require("zlib");

// Load local .env if present (keeps secrets out of git)
const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  }
}
const jsQR = require("jsqr");
const { Jimp } = require("jimp");
const { getUser, setUser, updateUser } = require("./firebase");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "15mb" }));
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});
app.use(express.static(path.join(__dirname, "public")));
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Session stores (users are persisted in Firebase Firestore via ./firebase)
const pendingSessions = new Map(); // phase1Token -> { email, createdAt }
const verifiedSessions = new Map(); // authToken -> user

const EMAIL_USER = (process.env.EMAIL_USER || "dineshkm713@gmail.com").trim();
const EMAIL_APP_PASSWORD = (process.env.EMAIL_APP_PASSWORD || "").replace(/\s+/g, "");

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: { user: EMAIL_USER, pass: EMAIL_APP_PASSWORD },
});

function isValidEmail(email) {
  if (typeof email !== "string") return false;
  const trimmed = email.trim();
  if (trimmed.length > 254) return false;
  return /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/.test(
    trimmed
  );
}

function isValidOtpPattern(otp) {
  return typeof otp === "string" && /^\d{6}$/.test(otp.trim());
}

// Verhoeff algorithm tables for official 12-digit Aadhaar checksum validation
const D_TABLE = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];

const P_TABLE = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

function validateVerhoeff(numStr) {
  if (!/^\d{12}$/.test(numStr) || /^(\d)\1{11}$/.test(numStr)) return false;
  let c = 0;
  const reversed = numStr.split("").reverse().map(Number);
  for (let i = 0; i < reversed.length; i++) {
    c = D_TABLE[c][P_TABLE[i % 8][reversed[i]]];
  }
  return c === 0;
}

// Simulated UIDAI e-KYC registry for prototype testing
const MOCK_AADHAAR_REGISTRY = {
  "999911112221": { name: "Ananya Sharma", gender: "Female", dob: "1998-05-14" },
  "999933334448": { name: "Priya Nair", gender: "Female", dob: "2001-11-22" },
  "888811112222": { name: "Rahul Verma", gender: "Male", dob: "1996-08-03" },
  "888833334449": { name: "Arjun Patel", gender: "Male", dob: "1999-02-19" },
};

// 1. Register + send OTP
app.post("/register", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!isValidEmail(email)) {
      return res.status(400).json({ ok: false, error: "Please enter a valid email address." });
    }
    const cleanEmail = email.trim().toLowerCase();
    const existing = await getUser(cleanEmail);
    if (existing?.verified) {
      return res.status(400).json({ ok: false, error: "Email already registered" });
    }

    let passwordHash = existing?.passwordHash || null;
    if (typeof password === "string" && password.length >= 8) {
      passwordHash = await bcrypt.hash(password, 10);
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    await setUser(cleanEmail, {
      email: cleanEmail,
      passwordHash,
      verified: false,
      otpHash: await bcrypt.hash(otp, 10),
      otpExpires: Date.now() + 10 * 60 * 1000,
      attempts: 0,
      updatedAt: new Date().toISOString(),
    });

    if (EMAIL_APP_PASSWORD) {
      await transporter.sendMail({
        from: EMAIL_USER,
        to: cleanEmail,
        subject: "Your verification code",
        text: `Your OTP is ${otp}. It expires in 10 minutes.`,
      });
      return res.json({
        ok: true,
        email: cleanEmail,
        deliveryMode: "smtp",
        message: "OTP sent to your email",
      });
    }

    console.log(`[DEMO OTP] From: ${EMAIL_USER} -> To: ${cleanEmail} | OTP: ${otp}`);
    return res.json({
      ok: true,
      email: cleanEmail,
      deliveryMode: "demo",
      demoOtp: otp,
      message: "OTP sent to your email (Demo mode: set EMAIL_APP_PASSWORD for live Gmail)",
    });
  } catch (err) {
    if (err.code === "EAUTH" || String(err.message).includes("535-5.7.8")) {
      console.error("[Gmail SMTP Auth Error]", err.message);
      return res.status(500).json({
        ok: false,
        error:
          "Gmail SMTP rejected the login (535-5.7.8). Use a 16-character Google App Password (not your normal Gmail password) in EMAIL_APP_PASSWORD.",
      });
    }
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// 2. Verify OTP
app.post("/verify-otp", async (req, res) => {
  try {
    const { email, otp, password } = req.body;
    if (!isValidEmail(email)) {
      return res.status(400).json({ ok: false, warning: true, error: "Invalid email format" });
    }
    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = String(otp || "").trim();

    if (!isValidOtpPattern(cleanOtp)) {
      return res.status(400).json({
        ok: false,
        warning: true,
        error: "Warning: OTP must be a 6-digit number",
      });
    }

    const user = await getUser(cleanEmail);
    if (!user || user.verified || !user.otpHash) {
      return res.status(400).json({ ok: false, warning: true, error: "Invalid request" });
    }

    if (Date.now() > user.otpExpires) {
      return res.status(400).json({ ok: false, warning: true, error: "OTP expired" });
    }
    if (user.attempts >= 5) {
      return res.status(429).json({
        ok: false,
        warning: true,
        error: "Too many attempts. Request a new OTP.",
      });
    }

    const valid = await bcrypt.compare(cleanOtp, user.otpHash);
    if (!valid) {
      const nextAttempts = (user.attempts || 0) + 1;
      await updateUser(cleanEmail, { attempts: nextAttempts });
      const remaining = 5 - nextAttempts;
      return res.status(400).json({
        ok: false,
        warning: true,
        error: `Warning: Incorrect OTP (${remaining} attempt(s) left)`,
      });
    }

    let finalPasswordHash = user.passwordHash;
    if (!finalPasswordHash) {
      if (typeof password !== "string" || password.length < 8) {
        return res.status(400).json({
          ok: false,
          warning: true,
          error: "Password must be at least 8 characters long",
        });
      }
      finalPasswordHash = await bcrypt.hash(password, 10);
    }

    await updateUser(cleanEmail, {
      passwordHash: finalPasswordHash,
      verified: true,
      otpHash: null,
      verifiedAt: new Date().toISOString(),
    });
    return res.json({
      ok: true,
      email: cleanEmail,
      message: "Email verified. You can now log in.",
    });
  } catch (err) {
    if (err.code === "EAUTH" || String(err.message).includes("535-5.7.8")) {
      console.error("[Gmail SMTP Auth Error]", err.message);
      return res.status(500).json({
        ok: false,
        error:
          "Gmail SMTP rejected the login (535-5.7.8). Use a 16-character Google App Password (not your normal Gmail password) in EMAIL_APP_PASSWORD.",
      });
    }
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// 3. Login (verified users only) -> proceeds to Phase 2 Aadhaar verification
app.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!isValidEmail(email) || typeof password !== "string") {
      return res.status(401).json({ ok: false, error: "Invalid credentials" });
    }
    const cleanEmail = email.trim().toLowerCase();
    const user = await getUser(cleanEmail);
    if (!user || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ ok: false, error: "Invalid credentials" });
    }
    if (!user.verified) {
      return res.status(403).json({ ok: false, error: "Please verify your email first" });
    }

    if (user.gender_verified_female === true) {
      const authToken = crypto.randomBytes(24).toString("hex");
      const verifiedUser = {
        email: cleanEmail,
        name: "Verified User",
        gender: "Female",
        gender_verified_female: true,
        analysisEngine: "profile-verified",
        verifiedAt: user.verifiedAt || new Date().toISOString(),
      };
      verifiedSessions.set(authToken, verifiedUser);
      return res.json({
        ok: true,
        gender_verified_female: true,
        authToken,
        user: verifiedUser,
        email: cleanEmail,
        message: "Welcome back! Female verification already completed on this account.",
      });
    }

    const phase1Token = crypto.randomBytes(24).toString("hex");
    pendingSessions.set(phase1Token, { email: cleanEmail, createdAt: Date.now() });

    return res.json({
      ok: true,
      gender_verified_female: false,
      phase1Token,
      email: cleanEmail,
      message: "Login successful. Proceed to Phase 2: Aadhaar QR Verification.",
    });
  } catch (err) {
    if (err.code === "EAUTH" || String(err.message).includes("535-5.7.8")) {
      console.error("[Gmail SMTP Auth Error]", err.message);
      return res.status(500).json({
        ok: false,
        error:
          "Gmail SMTP rejected the login (535-5.7.8). Use a 16-character Google App Password (not your normal Gmail password) in EMAIL_APP_PASSWORD.",
      });
    }
    return res.status(500).json({ ok: false, error: err.message });
  }
});

function detectGenderFromText(text) {
  if (!text) return "Unknown";
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. Highest-priority Aadhaar layout pattern: "<Regional> / Female" or "<Regional> / Male"
  for (const line of lines) {
    if (/\/\s*female\b/i.test(line)) return "Female";
    if (/\/\s*male\b/i.test(line)) return "Male";
  }

  // 2. Check the line immediately following DOB / Year of Birth (exact Aadhaar card position)
  for (let i = 0; i < lines.length - 1; i++) {
    if (/\b(dob|yob|year\s*of\s*birth)\b|\d{2}\/\d{2}\/\d{4}/i.test(lines[i])) {
      const nextLine = lines[i + 1];
      if (/\bfemale\b|\bwoman\b|महिला|स्त्री|ಸ್ತ್ರೀ|ಮಹಿಳೆ|பெண்|స్త్రీ|സ്ത്രീ/i.test(nextLine)) {
        return "Female";
      }
      if (/\bmale\b|\bman\b|पुरुष|ಪುರುಷ|ஆண்|పురుషుడు|പുരുഷൻ/i.test(nextLine)) {
        return "Male";
      }
    }
  }

  // 3. General fallback across full OCR/XML text (check Female first because "female" contains "male")
  if (
    /\bfemale\b|\bwoman\b|महिला|स्त्री|ಸ್ತ್ರೀ|ಮಹಿಳೆ|பெண்|స్త్రీ|സ്ത്രീ/i.test(text) ||
    /gender\s*[:=]\s*["']?f["']?/i.test(text)
  ) {
    return "Female";
  }
  if (
    /\bmale\b|\bman\b|पुरुष|ಪುರುಷ|ஆண்|పురుషుడు|പുരുഷൻ/i.test(text) ||
    /gender\s*[:=]\s*["']?m["']?/i.test(text)
  ) {
    return "Male";
  }
  return "Unknown";
}

function extractNameFromAadhaarText(text) {
  if (!text) return "Verified User";
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    if (/\b(dob|yob|year\s*of\s*birth)\b|\d{2}\/\d{2}\/\d{4}/i.test(lines[i]) && i > 0) {
      const candidate = lines[i - 1].replace(/[^a-zA-Z\s.]/g, "").trim();
      if (candidate.length >= 3 && !/government|india|authority|aadhaar/i.test(candidate)) {
        return candidate;
      }
    }
  }
  return "Verified User";
}

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const GEMINI_MODELS = ["gemini-3.8-flash", "gemini-3.8-flash-lite", "gemini-2.5-flash"];

async function analyzeWithGemini(mimeType, base64Data) {
  if (!GEMINI_API_KEY) return null;

  for (const model of GEMINI_MODELS) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        GEMINI_API_KEY
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: [
                    "Analyze this Indian Aadhaar card image.",
                    "Look specifically at the Aadhaar card section next to the holder's photo, directly below the Name and DOB line and above the 12-digit Aadhaar number.",
                    "In that exact spot, Aadhaar cards print '<regional language word> / Female' or '<regional language word> / Male' (for example 'ಸ್ತ್ರೀ / Female', 'महिला / Female', or 'पुरुष / Male').",
                    'Return ONLY valid JSON: {"gender": "Female" | "Male" | "Other" | "Unknown", "name": string}.',
                  ].join(" "),
                },
                { inlineData: { mimeType, data: base64Data } },
              ],
            },
          ],
          generationConfig: { responseMimeType: "application/json" },
        }),
      }
    );

    if (!res.ok) {
      const errBody = await res.text();
      console.warn(`[Gemini ${model}] HTTP ${res.status}:`, errBody.slice(0, 200));
      continue;
    }

    const payload = await res.json();
    const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (rawText) {
      return { ...JSON.parse(rawText), model };
    }
  }
  return null;
}

async function analyzeAadhaarDocument({ documentName, documentDataUrl }) {
  if (!documentDataUrl || !documentDataUrl.includes(",")) {
    return { gender: "Unknown", name: "Verified User", engine: "none" };
  }

  const [meta, base64Data] = documentDataUrl.split(",");
  const mimeMatch = meta.match(/^data:([^;]+);base64$/i);
  const mimeType = mimeMatch ? mimeMatch[1].toLowerCase() : "application/octet-stream";
  const buffer = Buffer.from(base64Data, "base64");

  // 1. Gemini Vision AI analysis
  if (GEMINI_API_KEY && (mimeType.startsWith("image/") || mimeType === "application/pdf")) {
    try {
      const geminiResult = await analyzeWithGemini(mimeType, base64Data);
      if (geminiResult?.gender && geminiResult.gender !== "Unknown") {
        return {
          gender: geminiResult.gender,
          name: geminiResult.name || "Verified User",
          engine: geminiResult.model || "gemini-3.8-flash",
        };
      }
    } catch (err) {
      console.warn("[Gemini Aadhaar analysis fallback to OCR]", err.message);
    }
  }

  // 2. Offline e-KYC XML or text-based PDF
  if (mimeType.includes("xml") || /\.xml$/i.test(documentName || "")) {
    const xmlText = buffer.toString("utf8");
    const nameMatch = xmlText.match(/\bname\s*=\s*["']([^"']+)["']/i);
    return {
      gender: detectGenderFromText(xmlText),
      name: nameMatch ? nameMatch[1] : "Verified User",
      engine: "xml-parser",
    };
  }

  // 3. Built-in AI OCR (Tesseract.js, lazy-loaded for serverless compatibility)
  if (mimeType.startsWith("image/")) {
    try {
      const Tesseract = require("tesseract.js");
      const firstPass = await Tesseract.recognize(buffer, "eng");
      let gender = detectGenderFromText(firstPass.data.text);
      let combinedText = firstPass.data.text;

      if (gender === "Unknown") {
        const sparsePass = await Tesseract.recognize(buffer, "eng", {
          tessedit_pageseg_mode: "11",
        });
        gender = detectGenderFromText(sparsePass.data.text);
        combinedText += "\n" + sparsePass.data.text;
      }

      return {
        gender,
        name: extractNameFromAadhaarText(combinedText),
        engine: "tesseract-ocr",
      };
    } catch (err) {
      console.warn("[Tesseract OCR unavailable]", err.message);
    }
  }

  // 4. PDF text fallback
  const pdfText = buffer.toString("latin1");
  return {
    gender: detectGenderFromText(pdfText),
    name: "Verified User",
    engine: "pdf-text",
  };
}

async function decodeQrFromImageBuffer(buffer) {
  try {
    const image = await Jimp.read(buffer);
    const { data, width, height } = image.bitmap;
    const decoded = jsQR(new Uint8ClampedArray(data), width, height);
    return decoded?.data || null;
  } catch (err) {
    console.warn("[QR decode warning]", err.message);
    return null;
  }
}

function normalizeQrGender(raw) {
  const g = String(raw || "").trim().toUpperCase();
  if (g === "F" || g === "FEMALE") return { code: "F", label: "Female" };
  if (g === "M" || g === "MALE") return { code: "M", label: "Male" };
  return { code: g || "UNKNOWN", label: "Unrecognized" };
}

function parseAadhaarQrPayload(qrPayload) {
  const raw = String(qrPayload || "").trim();
  if (!raw) throw new Error("Empty QR payload");

  // Format A: Legacy Aadhaar XML QR (<PrintLetterBarcodeData ... gender="F" ... />)
  if (raw.startsWith("<")) {
    const genderMatch = raw.match(/\bgender\s*=\s*["']([^"']+)["']/i);
    if (!genderMatch) throw new Error("Missing gender in XML QR");
    const norm = normalizeQrGender(genderMatch[1]);
    return {
      format: "aadhaar-xml-qr",
      genderCode: norm.code,
      gender: norm.label,
    };
  }

  // Format B: Modern UIDAI Aadhaar Secure QR (base-10 big integer -> zlib inflate -> 0xFF delimited fields)
  if (!/^\d+$/.test(raw)) {
    throw new Error("Unsupported QR payload format");
  }

  let hex = BigInt(raw).toString(16);
  if (hex.length % 2 !== 0) hex = "0" + hex;
  const compressed = Buffer.from(hex, "hex");
  const decompressed = zlib.inflateSync(compressed);

  // Split decompressed buffer by 0xFF delimiter; stop once we have the demographic fields (before photo bytes)
  const fields = [];
  let start = 0;
  for (let i = 0; i < decompressed.length && fields.length < 7; i++) {
    if (decompressed[i] === 0xff) {
      fields.push(decompressed.subarray(start, i).toString("latin1"));
      start = i + 1;
    }
  }

  if (fields.length < 5) {
    throw new Error("Incomplete Secure QR demographic fields");
  }

  // V2+ Secure QR may start with a version tag like "V2" / "V3" / "V4" at index 0
  const hasVersionPrefix = /^V\d+$/i.test(fields[0]);
  const offset = hasVersionPrefix ? 1 : 0;
  // Field order: [email_mobile_flag, referenceid, name, dob, gender, ...]
  const rawGender = fields[offset + 4];
  const norm = normalizeQrGender(rawGender);

  return {
    format: "aadhaar-secure-qr",
    genderCode: norm.code,
    gender: norm.label,
  };
}

// 4. Standalone Aadhaar QR Gender Verification Endpoint
app.post("/verify-qr-gender", async (req, res) => {
  try {
    let { qrPayload, imageDataUrl } = req.body;
    if (!qrPayload && imageDataUrl && imageDataUrl.includes(",")) {
      const base64Data = imageDataUrl.split(",")[1];
      const buffer = Buffer.from(base64Data, "base64");
      qrPayload = await decodeQrFromImageBuffer(buffer);
      if (!qrPayload) {
        return res.status(400).json({ allowed: false, reason: "qr_not_detected" });
      }
    }
    if (!qrPayload) {
      return res.status(400).json({ allowed: false, reason: "qr_not_detected" });
    }

    let parsed;
    try {
      parsed = parseAadhaarQrPayload(qrPayload);
    } catch {
      return res.status(400).json({ allowed: false, reason: "invalid_or_unsupported_qr" });
    }

    if (parsed.genderCode === "F") {
      return res.json({ allowed: true, gender: "F", format: parsed.format });
    }
    if (parsed.genderCode === "M") {
      return res.status(403).json({
        allowed: false,
        gender: "M",
        reason: "restricted_to_female_users",
      });
    }

    return res.status(400).json({ allowed: false, reason: "unrecognized_gender_value" });
  } catch (err) {
    return res.status(500).json({ allowed: false, error: err.message });
  }
});

// 5. Phase 2: Aadhaar Verification (Female Only - Secure QR first, then AI/OCR fallback)
app.post("/api/auth/phase2", async (req, res) => {
  try {
    const { phase1Token, aadhaarNumber, documentName, documentDataUrl, qrPayload } = req.body;

    if (!phase1Token || !pendingSessions.has(phase1Token)) {
      return res.status(401).json({
        ok: false,
        error: "Phase 1 email session expired or missing. Please complete Phase 1 first.",
      });
    }

    let verifiedGender = "Unknown";
    let analysisEngine = "demo-registry";

    // Path A: Direct QR Payload from Live Camera Scanner
    if (qrPayload) {
      try {
        const qrResult = parseAadhaarQrPayload(qrPayload);
        verifiedGender = qrResult.gender;
        analysisEngine = qrResult.format;
      } catch {
        return res.status(400).json({
          ok: false,
          error:
            "Invalid or unsupported Aadhaar QR code. Please align the Aadhaar QR square clearly and rescan.",
        });
      }
    } else {
      const cleanAadhaar = String(aadhaarNumber || "").replace(/[\s-]/g, "");
      if (aadhaarNumber && !validateVerhoeff(cleanAadhaar)) {
        return res.status(400).json({
          ok: false,
          error: "Invalid 12-digit Aadhaar number (failed UIDAI Verhoeff checksum).",
        });
      }

      if (!documentName) {
        return res.status(400).json({
          ok: false,
          error: "Please scan your Aadhaar QR code or upload your Aadhaar card.",
        });
      }

      if (documentDataUrl) {
        // Path B: Try Secure QR / XML QR extraction from uploaded image first
        const [, base64Data] = documentDataUrl.split(",");
        if (base64Data && /^data:image\//i.test(documentDataUrl)) {
          const decodedQr = await decodeQrFromImageBuffer(Buffer.from(base64Data, "base64"));
          if (decodedQr) {
            try {
              const qrResult = parseAadhaarQrPayload(decodedQr);
              verifiedGender = qrResult.gender;
              analysisEngine = qrResult.format;
            } catch {
              // Fall through to AI/OCR if QR wasn't an Aadhaar QR
            }
          }
        }

        // Path C: Fallback to Gemini Vision AI / Tesseract OCR / XML parser
        if (verifiedGender === "Unknown") {
          const aiResult = await analyzeAadhaarDocument({ documentName, documentDataUrl });
          verifiedGender = aiResult.gender;
          analysisEngine = aiResult.engine;
        }
      } else if (MOCK_AADHAAR_REGISTRY[cleanAadhaar]) {
        verifiedGender = MOCK_AADHAAR_REGISTRY[cleanAadhaar].gender;
      }
    }

    if (!verifiedGender || verifiedGender === "Unknown" || verifiedGender === "Unrecognized") {
      return res.status(400).json({
        ok: false,
        error:
          "Could not verify Gender from the Aadhaar QR/card. Please tilt to avoid glare and scan the QR square clearly.",
      });
    }

    if (verifiedGender.toLowerCase() !== "female") {
      pendingSessions.delete(phase1Token);
      return res.status(403).json({
        ok: false,
        rejected: true,
        detectedGender: verifiedGender,
        analysisEngine,
        error: `Login Rejected: This Women's Safety Zone Mapping platform is strictly for female users. Verification detected '${verifiedGender}'.`,
      });
    }

    const sessionData = pendingSessions.get(phase1Token);
    pendingSessions.delete(phase1Token);

    // Discard all sensitive Aadhaar fields immediately; store ONLY gender_verified_female: true
    const authToken = crypto.randomBytes(24).toString("hex");
    const verifiedUser = {
      email: sessionData.email,
      name: "Verified User",
      gender: "Female",
      gender_verified_female: true,
      analysisEngine,
      verifiedAt: new Date().toISOString(),
    };
    verifiedSessions.set(authToken, verifiedUser);
    await updateUser(sessionData.email, {
      gender_verified_female: true,
      lastLoginAt: verifiedUser.verifiedAt,
    });

    return res.json({
      ok: true,
      authToken,
      user: verifiedUser,
      message: "Aadhaar verified (Female). Welcome to SafeRoute Women's Safety Mapping!",
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

if (require.main === module) {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SafeRoute (Laptop): http://localhost:${PORT}`);
    const nets = os.networkInterfaces();
    for (const iface of Object.values(nets)) {
      for (const addr of iface || []) {
        if (addr.family === "IPv4" && !addr.internal) {
          console.log(`SafeRoute (Mobile on same Wi-Fi): http://${addr.address}:${PORT}`);
        }
      }
    }
  });
}

app.validateVerhoeff = validateVerhoeff;
app.isValidEmail = isValidEmail;
app.isValidOtpPattern = isValidOtpPattern;
app.detectGenderFromText = detectGenderFromText;
app.extractNameFromAadhaarText = extractNameFromAadhaarText;
app.parseAadhaarQrPayload = parseAadhaarQrPayload;

module.exports = app;
