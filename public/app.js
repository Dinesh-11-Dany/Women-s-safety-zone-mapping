// PWA Service Worker & Install Prompt
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

let deferredInstallPrompt = null;
const installPwaBtn = document.getElementById("install-pwa-btn");

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (installPwaBtn) installPwaBtn.classList.remove("hidden");
});

if (installPwaBtn) {
  installPwaBtn.addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    installPwaBtn.classList.add("hidden");
  });
}

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  if (installPwaBtn) installPwaBtn.classList.add("hidden");
});
const API_BASE =
  window.location.protocol === "file:" ||
  (window.location.port && window.location.port !== "3000")
    ? "http://localhost:3000"
    : "";

// Client-side state
let phase1Token = null;
let verifiedEmail = "";
let selectedFileName = "";
let selectedFileDataUrl = "";

// DOM elements
const alertBox = document.getElementById("alert-box");
const phase1Card = document.getElementById("phase1-card");
const phase2Card = document.getElementById("phase2-card");
const dashboardCard = document.getElementById("dashboard-card");

const step1 = document.getElementById("step-indicator-1");
const step2 = document.getElementById("step-indicator-2");
const step3 = document.getElementById("step-indicator-3");
const line1 = document.getElementById("step-line-1");
const line2 = document.getElementById("step-line-2");

const tabLogin = document.getElementById("tab-login");
const tabRegister = document.getElementById("tab-register");
const loginPanel = document.getElementById("login-panel");
const registerPanel = document.getElementById("register-panel");

const emailInput = document.getElementById("email");
const emailHint = document.getElementById("email-hint");
const passwordInput = document.getElementById("password");
const togglePasswordBtn = document.getElementById("toggle-password");

const regEmailInput = document.getElementById("reg-email");
const regEmailHint = document.getElementById("reg-email-hint");
const regPasswordInput = document.getElementById("reg-password");
const toggleRegPasswordBtn = document.getElementById("toggle-reg-password");
const otpVerifyForm = document.getElementById("otp-verify-form");
const otpInfoBox = document.getElementById("otp-info-box");
const otpInput = document.getElementById("otp-input");
const otpHint = document.getElementById("otp-hint");

const aadhaarInput = document.getElementById("aadhaar");
const aadhaarHint = document.getElementById("aadhaar-hint");
const aadhaarFileInput = document.getElementById("aadhaar-file");
const uploadZone = document.getElementById("upload-zone");
const filePreview = document.getElementById("file-preview");
const verifiedEmailPill = document.getElementById("verified-email-pill");

// Verhoeff checksum (mirrors server.js)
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

function isValidEmail(email) {
  return /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/.test(
    email.trim()
  );
}

function showAlert(message, type = "error") {
  alertBox.textContent = message;
  alertBox.className = `alert ${type}`;
}

function clearAlert() {
  alertBox.textContent = "";
  alertBox.className = "alert hidden";
}

function setPhase(phase) {
  const mainContainer = document.querySelector("main.container");
  if (mainContainer) mainContainer.classList.toggle("hidden", phase === 3);
  document.body.classList.toggle("suite-active", phase === 3);

  phase1Card.classList.toggle("hidden", phase !== 1);
  phase2Card.classList.toggle("hidden", phase !== 2);
  dashboardCard.classList.toggle("hidden", phase !== 3);

  [step1, step2, step3].forEach((el) => el.classList.remove("active", "done"));
  [line1, line2].forEach((el) => el.classList.remove("done"));

  if (phase === 1) {
    step1.classList.add("active");
  } else if (phase === 2) {
    step1.classList.add("done");
    line1.classList.add("done");
    step2.classList.add("active");
  } else if (phase === 3) {
    step1.classList.add("done");
    line1.classList.add("done");
    step2.classList.add("done");
    line2.classList.add("done");
    step3.classList.add("active", "done");

    const avatarEl = document.getElementById("suite-avatar");
    const originUrlEl = document.getElementById("suite-origin-url");
    if (avatarEl && verifiedEmail) avatarEl.textContent = verifiedEmail[0].toUpperCase();
    if (originUrlEl) originUrlEl.textContent = window.location.origin;

    initSafetyGoogleMap();
  }
}

function isValidOtpPattern(otp) {
  return /^\d{6}$/.test(otp.trim());
}

function switchAuthTab(mode) {
  clearAlert();
  const isLogin = mode === "login";
  tabLogin.classList.toggle("active", isLogin);
  tabRegister.classList.toggle("active", !isLogin);
  tabLogin.setAttribute("aria-selected", String(isLogin));
  tabRegister.setAttribute("aria-selected", String(!isLogin));
  loginPanel.classList.toggle("hidden", !isLogin);
  registerPanel.classList.toggle("hidden", isLogin);
}

tabLogin.addEventListener("click", () => switchAuthTab("login"));
tabRegister.addEventListener("click", () => switchAuthTab("register"));
document.getElementById("go-to-register").addEventListener("click", () => switchAuthTab("register"));
document.getElementById("go-to-login").addEventListener("click", () => switchAuthTab("login"));

function bindEmailHint(inputEl, hintEl) {
  inputEl.addEventListener("input", () => {
    const val = inputEl.value.trim();
    if (!val) {
      hintEl.textContent = "Must be a valid email format (e.g. name@domain.com)";
      hintEl.className = "hint";
    } else if (isValidEmail(val)) {
      hintEl.textContent = "Valid email format";
      hintEl.className = "hint valid";
    } else {
      hintEl.textContent = "Invalid email format";
      hintEl.className = "hint invalid";
    }
  });
}

bindEmailHint(emailInput, emailHint);
bindEmailHint(regEmailInput, regEmailHint);

// Show OTP input section as soon as the user enters a valid email
regEmailInput.addEventListener("input", () => {
  const val = regEmailInput.value.trim();
  if (isValidEmail(val)) {
    otpVerifyForm.classList.remove("hidden");
    if (!otpInfoBox.dataset.sentFor || otpInfoBox.dataset.sentFor !== val.toLowerCase()) {
      otpInfoBox.textContent = `Sending a 6-digit OTP to ${val}...`;
    }
  } else {
    otpVerifyForm.classList.add("hidden");
    delete otpInfoBox.dataset.sentFor;
  }
});

// Automatically generate & send random OTP to the entered email when user finishes typing it
regEmailInput.addEventListener("blur", async () => {
  const val = regEmailInput.value.trim();
  if (isValidEmail(val) && otpInfoBox.dataset.sentFor !== val.toLowerCase()) {
    await requestRegistrationOtp();
  }
});

// Live OTP pattern hint
otpInput.addEventListener("input", () => {
  otpInput.value = otpInput.value.replace(/\D/g, "").slice(0, 6);
  const val = otpInput.value;
  if (!val) {
    otpHint.textContent = "Pattern: exactly 6 digits (0-9)";
    otpHint.className = "hint";
  } else if (isValidOtpPattern(val)) {
    otpHint.textContent = "Valid 6-digit OTP pattern";
    otpHint.className = "hint valid";
  } else {
    otpHint.textContent = `Enter 6 digits (${val.length}/6)`;
    otpHint.className = "hint invalid";
  }
});

// Toggle password visibility
function bindPasswordToggle(btn, input) {
  btn.addEventListener("click", () => {
    const isPwd = input.type === "password";
    input.type = isPwd ? "text" : "password";
    btn.textContent = isPwd ? "Hide" : "Show";
  });
}

bindPasswordToggle(togglePasswordBtn, passwordInput);
bindPasswordToggle(toggleRegPasswordBtn, regPasswordInput);

async function requestRegistrationOtp() {
  clearAlert();
  const email = regEmailInput.value.trim();
  const password = regPasswordInput.value;

  if (!isValidEmail(email)) {
    return showAlert("Please enter a valid email address before requesting OTP.");
  }

  try {
    const res = await fetch(`${API_BASE}/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      return showAlert(data.error || "Failed to send OTP.");
    }

    otpVerifyForm.classList.remove("hidden");
    otpInput.value = "";
    otpHint.textContent = "Pattern: exactly 6 digits (0-9)";
    otpHint.className = "hint";

    let infoText = `OTP sent to ${data.email}. Enter the 6-digit code below to verify.`;
    if (data.deliveryMode === "demo" && data.demoOtp) {
      infoText += ` (Demo OTP: ${data.demoOtp})`;
    }
    otpInfoBox.dataset.sentFor = data.email.toLowerCase();
    otpInfoBox.textContent = infoText;
    showAlert(data.message, "success");
  } catch {
    showAlert("Unable to reach the authentication server.");
  }
}

// Register Step 1: Send OTP
document.getElementById("register-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await requestRegistrationOtp();
});

document.getElementById("resend-otp-btn").addEventListener("click", async () => {
  await requestRegistrationOtp();
});

// Register Step 2: Verify OTP via pattern matching + server check
otpVerifyForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearAlert();

  const email = regEmailInput.value.trim();
  const otp = otpInput.value.trim();
  const password = regPasswordInput.value;

  if (password.length < 8) {
    return showAlert("Please enter a password (minimum 8 characters) before verifying OTP.", "warning");
  }
  if (!isValidOtpPattern(otp)) {
    return showAlert("Warning: OTP must be a 6-digit number (pattern: 000000-999999).", "warning");
  }

  try {
    const res = await fetch(`${API_BASE}/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, otp, password }),
    });
    const data = await res.json();

    if (!res.ok || !data.ok) {
      return showAlert(data.error || "Warning: OTP verification failed.", data.warning ? "warning" : "error");
    }

    // Registration complete -> push to Login with registered email pre-filled
    otpVerifyForm.classList.add("hidden");
    document.getElementById("register-form").reset();
    switchAuthTab("login");
    emailInput.value = data.email;
    emailInput.dispatchEvent(new Event("input"));
    passwordInput.focus();
    showAlert(data.message, "success");
  } catch {
    showAlert("Unable to reach the authentication server.");
  }
});

// Phase 1 Submit
document.getElementById("phase1-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  clearAlert();

  const email = emailInput.value.trim();
  const password = passwordInput.value;

  if (!isValidEmail(email)) {
    return showAlert("Please enter a valid email address.");
  }
  if (password.length < 8) {
    return showAlert("Password must be at least 8 characters long.");
  }

  try {
    const res = await fetch(`${API_BASE}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      return showAlert(data.error || "Phase 1 verification failed.");
    }

    if (data.gender_verified_female === true && data.user) {
      clearAlert();
      document.getElementById("welcome-title").textContent = "Welcome back!";
      document.getElementById(
        "welcome-meta"
      ).textContent = `${data.user.email} • Verified Female Account`;
      setPhase(3);
      return;
    }

    phase1Token = data.phase1Token;
    verifiedEmail = data.email;
    verifiedEmailPill.textContent = `Verified Email: ${verifiedEmail}`;
    showAlert(data.message, "success");
    setPhase(2);
  } catch {
    showAlert("Unable to reach the authentication server.");
  }
});

// Format Aadhaar as XXXX XXXX XXXX & validate Verhoeff checksum
function formatAadhaar(digits) {
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ").trim();
}

function updateAadhaarHint(clean) {
  if (!clean.length) {
    aadhaarHint.textContent = "Validated using official UIDAI Verhoeff checksum";
    aadhaarHint.className = "hint";
  } else if (clean.length < 12) {
    aadhaarHint.textContent = `${clean.length}/12 digits entered`;
    aadhaarHint.className = "hint";
  } else if (validateVerhoeff(clean)) {
    aadhaarHint.textContent = "Valid 12-digit Aadhaar checksum";
    aadhaarHint.className = "hint valid";
  } else {
    aadhaarHint.textContent = "Invalid Aadhaar number (Verhoeff checksum failed)";
    aadhaarHint.className = "hint invalid";
  }
}

aadhaarInput.addEventListener("input", () => {
  const digits = aadhaarInput.value.replace(/\D/g, "").slice(0, 12);
  aadhaarInput.value = formatAadhaar(digits);
  updateAadhaarHint(digits);
});

// File upload & drag-drop handling
function handleFileSelected(file) {
  if (!file) return;
  selectedFileName = file.name;
  selectedFileDataUrl = "";

  const reader = new FileReader();
  reader.onload = () => {
    selectedFileDataUrl = typeof reader.result === "string" ? reader.result : "";
  };
  reader.readAsDataURL(file);

  filePreview.innerHTML = `<span>Attached: <strong>${escapeHtml(file.name)}</strong> (${Math.round(
    file.size / 1024
  )} KB) — Ready for AI analysis</span>`;
  filePreview.classList.remove("hidden");
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);
}

aadhaarFileInput.addEventListener("change", () => {
  if (aadhaarFileInput.files[0]) {
    handleFileSelected(aadhaarFileInput.files[0]);
  }
});

uploadZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  uploadZone.classList.add("dragover");
});

uploadZone.addEventListener("dragleave", () => {
  uploadZone.classList.remove("dragover");
});

uploadZone.addEventListener("drop", (e) => {
  e.preventDefault();
  uploadZone.classList.remove("dragover");
  if (e.dataTransfer.files[0]) {
    handleFileSelected(e.dataTransfer.files[0]);
  }
});

// Demo quick-fill buttons
document.getElementById("demo-female-btn").addEventListener("click", () => {
  clearAlert();
  aadhaarInput.value = formatAadhaar("999911112221");
  updateAadhaarHint("999911112221");
  selectedFileName = "ananya_aadhaar_demo.png";
  selectedFileDataUrl = "";
  filePreview.innerHTML = `<span>Attached: <strong>${selectedFileName}</strong> (Demo e-KYC)</span>`;
  filePreview.classList.remove("hidden");
});

document.getElementById("demo-male-btn").addEventListener("click", () => {
  clearAlert();
  aadhaarInput.value = formatAadhaar("888811112222");
  updateAadhaarHint("888811112222");
  selectedFileName = "rahul_aadhaar_demo.png";
  selectedFileDataUrl = "";
  filePreview.innerHTML = `<span>Attached: <strong>${selectedFileName}</strong> (Demo e-KYC)</span>`;
  filePreview.classList.remove("hidden");
});

// Live Camera QR Scanner (Html5Qrcode)
let html5QrScanner = null;
const startQrScanBtn = document.getElementById("start-qr-scan-btn");
const stopQrScanBtn = document.getElementById("stop-qr-scan-btn");
const qrReaderEl = document.getElementById("qr-reader");

async function stopQrScanner() {
  if (html5QrScanner) {
    try {
      await html5QrScanner.stop();
      html5QrScanner.clear();
    } catch {
      // ignore if already stopped
    }
    html5QrScanner = null;
  }
  qrReaderEl.classList.add("hidden");
  stopQrScanBtn.classList.add("hidden");
  startQrScanBtn.classList.remove("hidden");
}

async function submitPhase2Verification(payload) {
  phase2SubmitBtn.disabled = true;
  phase2SubmitBtn.textContent = "Verifying Aadhaar...";
  try {
    const res = await fetch(`${API_BASE}/api/auth/phase2`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    if (!res.ok || !data.ok) {
      if (data.rejected) {
        phase1Token = null;
        showAlert(data.error, "error");
        return;
      }
      return showAlert(data.error || "Aadhaar verification failed.");
    }

    clearAlert();
    document.getElementById("welcome-title").textContent = "Welcome to SafeRoute";
    document.getElementById(
      "welcome-meta"
    ).textContent = `${data.user.email} • Verified Female (${data.user.analysisEngine})`;
    setPhase(3);
  } catch {
    showAlert("Unable to reach the authentication server.");
  } finally {
    phase2SubmitBtn.disabled = false;
    phase2SubmitBtn.textContent = "Verify Aadhaar & Enter Map";
  }
}

startQrScanBtn.addEventListener("click", async () => {
  clearAlert();
  if (typeof Html5Qrcode === "undefined") {
    return showAlert("Camera QR library failed to load. Please upload an Aadhaar QR image instead.");
  }

  qrReaderEl.classList.remove("hidden");
  startQrScanBtn.classList.add("hidden");
  stopQrScanBtn.classList.remove("hidden");

  try {
    html5QrScanner = new Html5Qrcode("qr-reader");
    await html5QrScanner.start(
      { facingMode: "environment" },
      { fps: 10, qrbox: { width: 240, height: 240 } },
      async (decodedText) => {
        await stopQrScanner();
        showAlert("QR captured! Verifying Aadhaar Secure QR...", "success");
        await submitPhase2Verification({
          phase1Token,
          qrPayload: decodedText,
        });
      }
    );
  } catch (err) {
    await stopQrScanner();
    showAlert(
      `Camera unavailable (${err?.message || "permission denied"}). You can upload an Aadhaar QR image below.`
    );
  }
});

stopQrScanBtn.addEventListener("click", stopQrScanner);

// Back to Phase 1
document.getElementById("back-to-phase1").addEventListener("click", async () => {
  await stopQrScanner();
  clearAlert();
  setPhase(1);
});

// Phase 2 Submit (Image / XML / PDF / Demo upload)
const phase2SubmitBtn = document.getElementById("phase2-submit");
document.getElementById("phase2-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  clearAlert();

  const cleanAadhaar = aadhaarInput.value.replace(/\D/g, "");
  if (cleanAadhaar && !validateVerhoeff(cleanAadhaar)) {
    return showAlert("Entered 12-digit Aadhaar number failed Verhoeff checksum.");
  }
  if (!selectedFileName) {
    return showAlert("Please scan your Aadhaar QR code or upload your Aadhaar card image/XML.");
  }

  await submitPhase2Verification({
    phase1Token,
    aadhaarNumber: cleanAadhaar,
    documentName: selectedFileName,
    documentDataUrl: selectedFileDataUrl,
  });
});

// Logout (both sidebar and topbar buttons)
function performLogout() {
  phase1Token = null;
  verifiedEmail = "";
  selectedFileName = "";
  selectedFileDataUrl = "";
  document.getElementById("phase1-form").reset();
  document.getElementById("phase2-form").reset();
  filePreview.classList.add("hidden");
  clearAlert();
  setPhase(1);
}

document.getElementById("logout-btn").addEventListener("click", performLogout);
document.getElementById("topbar-logout-btn").addEventListener("click", performLogout);

// ======================================================
// WSZM Urban Safety & Navigation Suite (Google Maps + Leaflet Fallback)
// ======================================================
let mapEngine = null; // "google" | "leaflet"
let safetyMap = null;
let leafletMap = null;
let leafletTileLayer = null;
let leafletSatLayer = null;
let isSatellite = false;
let gridLayers = [];
let gridEnabled = true;
let activeZoneFilter = "all"; // "all" | "safe" | "moderate" | "caution"
let activeTimeMode = "auto"; // "auto" | "day" | "night"
let userLocation = null;
let userMarker = null;
let directionsService = null;
let directionsRenderer = null;
let routePolyline = null;
let gridInfoWindow = null;
let suiteControlsWired = false;

function showMapNotice(text) {
  const notice = document.getElementById("map-notice");
  const noticeText = document.getElementById("map-notice-text");
  if (!notice || !noticeText) return;
  noticeText.textContent = text;
  notice.classList.remove("hidden");
}

function computeCellSafetyScore(latIdx, lngIdx) {
  const hash = Math.abs(Math.sin(latIdx * 12.9898 + lngIdx * 78.233) * 43758.5453);
  let score = Math.floor((hash - Math.floor(hash)) * 101);
  if (activeTimeMode === "night") score = Math.max(0, score - 18);
  if (activeTimeMode === "day") score = Math.min(100, score + 10);
  return score;
}

function getGridStepForZoom(zoom) {
  if (zoom <= 3) return 15;
  if (zoom <= 5) return 5;
  if (zoom <= 7) return 1.5;
  if (zoom <= 9) return 0.4;
  if (zoom <= 11) return 0.1;
  if (zoom <= 13) return 0.025;
  return 0.008;
}

function clearGridCells() {
  for (const item of gridLayers) {
    if (mapEngine === "google") item.setMap(null);
    else if (mapEngine === "leaflet" && leafletMap) leafletMap.removeLayer(item);
  }
  gridLayers = [];
}

function classifyScore(score) {
  if (score < 40) return { key: "caution", color: "#ef4444", label: "Caution Zone (Avoid After Dark)" };
  if (score < 70) return { key: "moderate", color: "#f59e0b", label: "Moderate Lighting Zone" };
  return { key: "safe", color: "#22c55e", label: "High Safety Zone" };
}

function renderSafetyGrid() {
  clearGridCells();
  const statusEl = document.getElementById("grid-status");
  const badgeEl = document.getElementById("grid-count-badge");

  if (!gridEnabled || (!safetyMap && !leafletMap)) {
    if (statusEl) statusEl.textContent = "Grid overlay hidden";
    if (badgeEl) badgeEl.textContent = "0";
    return;
  }

  let swLat, swLng, neLat, neLng, zoom;
  if (mapEngine === "google" && safetyMap) {
    const b = safetyMap.getBounds();
    if (!b) return;
    swLat = b.getSouthWest().lat();
    swLng = b.getSouthWest().lng();
    neLat = b.getNorthEast().lat();
    neLng = b.getNorthEast().lng();
    zoom = safetyMap.getZoom() || 4;
  } else if (mapEngine === "leaflet" && leafletMap) {
    const b = leafletMap.getBounds();
    swLat = b.getSouthWest().lat;
    swLng = b.getSouthWest().lng;
    neLat = b.getNorthEast().lat;
    neLng = b.getNorthEast().lng;
    zoom = leafletMap.getZoom() || 4;
  } else {
    return;
  }

  const step = getGridStepForZoom(zoom);
  const startLat = Math.floor(swLat / step) * step;
  const endLat = Math.ceil(neLat / step) * step;
  const startLng = Math.floor(swLng / step) * step;
  const endLng = Math.ceil(neLng / step) * step;

  let count = 0;
  const maxCells = 80;

  for (let lat = startLat; lat < endLat && count < maxCells; lat += step) {
    for (let lng = startLng; lng < endLng && count < maxCells; lng += step) {
      const latIdx = Math.round(lat / step);
      const lngIdx = Math.round(lng / step);
      const score = computeCellSafetyScore(latIdx, lngIdx);
      const zone = classifyScore(score);

      if (activeZoneFilter !== "all" && zone.key !== activeZoneFilter) continue;

      const popupHtml = `<div style="color:#111;font-family:sans-serif;min-width:170px;">
        <strong>Grid Cell #${latIdx}:${lngIdx}</strong><br/>
        <span>Status: <b>${zone.label}</b></span><br/>
        <span>Safety Score: <b>${score}/100</b></span><br/>
        <small>Center: ${(lat + step / 2).toFixed(4)}, ${(lng + step / 2).toFixed(4)}</small>
      </div>`;

      if (mapEngine === "google") {
        const rect = new google.maps.Rectangle({
          strokeColor: zone.color,
          strokeOpacity: 0.75,
          strokeWeight: 1,
          fillColor: zone.color,
          fillOpacity: 0.22,
          map: safetyMap,
          bounds: { south: lat, north: Math.min(lat + step, 85), west: lng, east: lng + step },
        });
        rect.addListener("click", () => {
          gridInfoWindow.setContent(popupHtml);
          gridInfoWindow.setPosition({ lat: lat + step / 2, lng: lng + step / 2 });
          gridInfoWindow.open(safetyMap);
        });
        gridLayers.push(rect);
      } else if (mapEngine === "leaflet") {
        const rect = L.rectangle(
          [
            [lat, lng],
            [Math.min(lat + step, 85), lng + step],
          ],
          { color: zone.color, weight: 1, fillColor: zone.color, fillOpacity: 0.22 }
        ).addTo(leafletMap);
        rect.bindPopup(popupHtml);
        gridLayers.push(rect);
      }
      count++;
    }
  }

  if (statusEl) statusEl.textContent = `Showing ${count} safety grid cells (Zoom ${zoom})`;
  if (badgeEl) badgeEl.textContent = String(count);
}

function centerOnUserLocation() {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      userLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      if (mapEngine === "google" && safetyMap) {
        safetyMap.setCenter(userLocation);
        safetyMap.setZoom(14);
        if (userMarker) userMarker.setMap(null);
        userMarker = new google.maps.Marker({
          position: userLocation,
          map: safetyMap,
          title: "Your Current Location",
        });
      } else if (mapEngine === "leaflet" && leafletMap) {
        leafletMap.setView([userLocation.lat, userLocation.lng], 14);
        if (userMarker) leafletMap.removeLayer(userMarker);
        userMarker = L.marker([userLocation.lat, userLocation.lng]).addTo(leafletMap).bindPopup("Your Current Location");
      }
    },
    () => {}
  );
}

function switchToLeafletFallback(reason) {
  if (mapEngine === "leaflet" && leafletMap) return;
  const mapEl = document.getElementById("google-map");
  if (!mapEl || typeof L === "undefined") return;

  clearGridCells();
  safetyMap = null;
  mapEngine = "leaflet";
  mapEl.innerHTML = "";

  leafletMap = L.map(mapEl, {
    zoomControl: false,
    minZoom: 3,
    maxZoom: 19,
    maxBounds: [
      [-85, -180],
      [85, 180],
    ],
    maxBoundsViscosity: 1.0,
    worldCopyJump: false,
  }).setView([20.5937, 78.9629], 5);

  leafletTileLayer = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    noWrap: true,
    bounds: [
      [-85, -180],
      [85, 180],
    ],
    attribution: "&copy; OpenStreetMap",
  }).addTo(leafletMap);

  leafletSatLayer = L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    {
      maxZoom: 19,
      noWrap: true,
      bounds: [
        [-85, -180],
        [85, 180],
      ],
      attribution: "&copy; Esri",
    }
  );

  leafletMap.on("moveend zoomend", renderSafetyGrid);
  setTimeout(() => {
    leafletMap.invalidateSize();
    renderSafetyGrid();
  }, 150);
  centerOnUserLocation();

  if (reason) showMapNotice(reason);
}

window.onGmAuthFailure = () => {
  switchToLeafletFallback(
    "Google Maps API key reported an authorization error; switched to live OpenStreetMap Safety Grid."
  );
};

async function calculateSafeRoute() {
  const destVal = document.getElementById("route-dest").value.trim();
  const originEl = document.getElementById("route-origin");
  const originVal = originEl ? originEl.value.trim() : "";

  if (!destVal) {
    return showMapNotice("Enter a destination in the search bar first.");
  }

  if (mapEngine === "google" && directionsService && directionsRenderer) {
    const origin = originVal || userLocation || safetyMap.getCenter();
    directionsService.route(
      { origin, destination: destVal, travelMode: google.maps.TravelMode.WALKING },
      (result, status) => {
        if (status === "OK") {
          directionsRenderer.setDirections(result);
        } else {
          showMapNotice(`Could not calculate route (${status}).`);
        }
      }
    );
    return;
  }

  if (mapEngine === "leaflet" && leafletMap) {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(destVal)}`
      );
      const places = await res.json();
      if (!places.length) return showMapNotice("Destination not found.");
      const destLat = parseFloat(places[0].lat);
      const destLng = parseFloat(places[0].lon);
      const start = userLocation || { lat: leafletMap.getCenter().lat, lng: leafletMap.getCenter().lng };

      if (routePolyline) leafletMap.removeLayer(routePolyline);
      routePolyline = L.polyline(
        [
          [start.lat, start.lng],
          [destLat, destLng],
        ],
        { color: "#14b8a6", weight: 5 }
      ).addTo(leafletMap);
      leafletMap.fitBounds(routePolyline.getBounds(), { padding: [40, 40] });
    } catch {
      showMapNotice("Unable to search destination right now.");
    }
  }
}

function wireSuiteControls() {
  if (suiteControlsWired) return;
  suiteControlsWired = true;

  const sidebar = document.getElementById("suite-sidebar");
  document.getElementById("mobile-menu-btn").addEventListener("click", () => {
    sidebar.classList.toggle("open");
  });

  document.getElementById("search-menu-btn").addEventListener("click", () => {
    if (window.innerWidth <= 820) {
      sidebar.classList.toggle("open");
    } else {
      sidebar.classList.toggle("collapsed");
      setTimeout(() => {
        if (mapEngine === "google" && safetyMap) google.maps.event.trigger(safetyMap, "resize");
        else if (mapEngine === "leaflet" && leafletMap) leafletMap.invalidateSize();
      }, 100);
    }
  });

  document.getElementById("directions-btn").addEventListener("click", () => {
    const drawer = document.getElementById("suite-drawer");
    document.getElementById("drawer-title").textContent = "Route & Destination";
    drawer.classList.toggle("hidden");
    if (!drawer.classList.contains("hidden")) {
      document.getElementById("route-origin").focus();
    }
  });

  document.getElementById("collapse-search-btn").addEventListener("click", () => {
    const box = document.getElementById("floating-search-box");
    const chevron = document.getElementById("collapse-chevron");
    const isCollapsed = box.classList.toggle("collapsed");
    chevron.style.transform = isCollapsed ? "rotate(180deg)" : "";
  });

  document.getElementById("route-dest").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      calculateSafeRoute();
    }
  });

  document.querySelectorAll(".suite-nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".suite-nav-item").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      sidebar.classList.remove("open");

      const view = btn.dataset.view;
      const drawer = document.getElementById("suite-drawer");
      const title = document.getElementById("drawer-title");
      if (view === "map") {
        drawer.classList.add("hidden");
      } else {
        title.textContent = view === "route" ? "Route Safety Studio" : "Zone Safety Stats";
        drawer.classList.remove("hidden");
      }
    });
  });

  document.getElementById("close-drawer-btn").addEventListener("click", () => {
    document.getElementById("suite-drawer").classList.add("hidden");
  });

  document.querySelectorAll(".time-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".time-pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeTimeMode = btn.dataset.time;
      renderSafetyGrid();
    });
  });

  document.querySelectorAll(".zone-pill[data-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".zone-pill[data-filter]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeZoneFilter = btn.dataset.filter;
      renderSafetyGrid();
    });
  });

  document.getElementById("toggle-grid-btn").addEventListener("click", (e) => {
    gridEnabled = !gridEnabled;
    e.target.textContent = gridEnabled ? "Grid: ON" : "Grid: OFF";
    renderSafetyGrid();
  });

  document.getElementById("my-location-btn").addEventListener("click", centerOnUserLocation);
  document.getElementById("suite-my-loc-btn").addEventListener("click", centerOnUserLocation);

  document.getElementById("zoom-in-btn").addEventListener("click", () => {
    if (mapEngine === "google" && safetyMap) safetyMap.setZoom((safetyMap.getZoom() || 4) + 1);
    else if (mapEngine === "leaflet" && leafletMap) leafletMap.zoomIn();
  });

  document.getElementById("zoom-out-btn").addEventListener("click", () => {
    if (mapEngine === "google" && safetyMap) safetyMap.setZoom((safetyMap.getZoom() || 4) - 1);
    else if (mapEngine === "leaflet" && leafletMap) leafletMap.zoomOut();
  });

  document.getElementById("layer-toggle-btn").addEventListener("click", () => {
    isSatellite = !isSatellite;
    if (mapEngine === "google" && safetyMap) {
      safetyMap.setMapTypeId(isSatellite ? "hybrid" : "roadmap");
    } else if (mapEngine === "leaflet" && leafletMap) {
      if (isSatellite) {
        leafletMap.removeLayer(leafletTileLayer);
        leafletSatLayer.addTo(leafletMap);
      } else {
        leafletMap.removeLayer(leafletSatLayer);
        leafletTileLayer.addTo(leafletMap);
      }
    }
  });

  document.getElementById("sos-btn").addEventListener("click", () => {
    const coords = userLocation ? `${userLocation.lat.toFixed(5)}, ${userLocation.lng.toFixed(5)}` : "GPS pending";
    showMapNotice(`SOS Emergency Alert Ready — Women's Helpline: 1091 / 112 (Location: ${coords})`);
  });

  document.getElementById("close-notice-btn").addEventListener("click", () => {
    document.getElementById("map-notice").classList.add("hidden");
  });

  document.getElementById("find-route-btn").addEventListener("click", calculateSafeRoute);
  document.getElementById("drawer-route-btn").addEventListener("click", calculateSafeRoute);
}

function initSafetyGoogleMap() {
  wireSuiteControls();
  const mapEl = document.getElementById("google-map");
  if (!mapEl) return;

  if (window.__gmAuthFailed || typeof google === "undefined" || !google.maps) {
    switchToLeafletFallback(
      window.__gmAuthFailed
        ? "Google Maps API key reported an authorization error; using live OpenStreetMap Safety Grid."
        : "Google Maps script unavailable; using live OpenStreetMap Safety Grid."
    );
    return;
  }

  if (mapEngine === "leaflet" && leafletMap) {
    setTimeout(() => {
      leafletMap.invalidateSize();
      renderSafetyGrid();
    }, 150);
    return;
  }

  if (mapEngine === "google" && safetyMap) {
    google.maps.event.trigger(safetyMap, "resize");
    renderSafetyGrid();
    return;
  }

  mapEngine = "google";
  let googleTilesLoaded = false;
  safetyMap = new google.maps.Map(mapEl, {
    center: { lat: 20.5937, lng: 78.9629 },
    zoom: 5,
    minZoom: 3,
    maxZoom: 20,
    gestureHandling: "greedy",
    restriction: {
      latLngBounds: { north: 85, south: -85, west: -180, east: 180 },
      strictBounds: false,
    },
    disableDefaultUI: true,
    mapTypeControl: false,
    streetViewControl: false,
  });

  gridInfoWindow = new google.maps.InfoWindow();
  directionsService = new google.maps.DirectionsService();
  directionsRenderer = new google.maps.DirectionsRenderer({
    map: safetyMap,
    polylineOptions: { strokeColor: "#14b8a6", strokeWeight: 5 },
  });

  if (google.maps.places) {
    new google.maps.places.Autocomplete(document.getElementById("route-dest"));
    const originEl = document.getElementById("route-origin");
    if (originEl) new google.maps.places.Autocomplete(originEl);
  }

  safetyMap.addListener("tilesloaded", () => {
    googleTilesLoaded = true;
  });
  safetyMap.addListener("idle", renderSafetyGrid);
  centerOnUserLocation();

  // If Google Maps tiles fail to load (e.g. key restriction/billing), auto-switch to Leaflet
  setTimeout(() => {
    if (mapEngine === "google" && (!googleTilesLoaded || window.__gmAuthFailed)) {
      switchToLeafletFallback(
        "Google Maps could not authorize tiles; switched to live OpenStreetMap Safety Grid."
      );
    }
  }, 2500);
}
