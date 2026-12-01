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
  phase1Card.classList.toggle("hidden", phase !== 1);
  phase2Card.classList.toggle("hidden", phase !== 2);
  dashboardCard.classList.toggle("hidden", phase !== 3);
  document.querySelector(".container").classList.toggle("wide", phase === 3);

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

// Logout
document.getElementById("logout-btn").addEventListener("click", () => {
  phase1Token = null;
  verifiedEmail = "";
  selectedFileName = "";
  selectedFileDataUrl = "";
  document.getElementById("phase1-form").reset();
  document.getElementById("phase2-form").reset();
  filePreview.classList.add("hidden");
  clearAlert();
  setPhase(1);
});

// ======================================================
// Google Maps World View + Safety Zone Grid Cells
// ======================================================
let safetyMap = null;
let gridRectangles = [];
let gridEnabled = true;
let userLocation = null;
let userMarker = null;
let directionsService = null;
let directionsRenderer = null;
let gridInfoWindow = null;

function computeCellSafetyScore(latIdx, lngIdx) {
  const hash = Math.abs(Math.sin(latIdx * 12.9898 + lngIdx * 78.233) * 43758.5453);
  return Math.floor((hash - Math.floor(hash)) * 101);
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
  for (const rect of gridRectangles) {
    rect.setMap(null);
  }
  gridRectangles = [];
}

function renderSafetyGrid() {
  clearGridCells();
  const statusEl = document.getElementById("grid-status");
  if (!safetyMap || !gridEnabled) {
    statusEl.textContent = "Grid overlay hidden";
    return;
  }

  const bounds = safetyMap.getBounds();
  if (!bounds) return;

  const zoom = safetyMap.getZoom() || 4;
  const step = getGridStepForZoom(zoom);
  const sw = bounds.getSouthWest();
  const ne = bounds.getNorthEast();

  const startLat = Math.floor(sw.lat() / step) * step;
  const endLat = Math.ceil(ne.lat() / step) * step;
  const startLng = Math.floor(sw.lng() / step) * step;
  const endLng = Math.ceil(ne.lng() / step) * step;

  let count = 0;
  const maxCells = 80;

  for (let lat = startLat; lat < endLat && count < maxCells; lat += step) {
    for (let lng = startLng; lng < endLng && count < maxCells; lng += step) {
      const latIdx = Math.round(lat / step);
      const lngIdx = Math.round(lng / step);
      const score = computeCellSafetyScore(latIdx, lngIdx);

      let color = "#22c55e";
      let label = "High Safety Zone";
      if (score < 40) {
        color = "#ef4444";
        label = "Caution Zone (Avoid After Dark)";
      } else if (score < 70) {
        color = "#f59e0b";
        label = "Moderate Lighting Zone";
      }

      const rect = new google.maps.Rectangle({
        strokeColor: color,
        strokeOpacity: 0.7,
        strokeWeight: 1,
        fillColor: color,
        fillOpacity: 0.22,
        map: safetyMap,
        bounds: {
          south: lat,
          north: Math.min(lat + step, 85),
          west: lng,
          east: lng + step,
        },
      });

      rect.addListener("click", () => {
        const centerLat = (lat + step / 2).toFixed(4);
        const centerLng = (lng + step / 2).toFixed(4);
        gridInfoWindow.setContent(
          `<div style="color:#111;font-family:sans-serif;min-width:170px;">
            <strong>Grid Cell #${latIdx}:${lngIdx}</strong><br/>
            <span>Status: <b>${label}</b></span><br/>
            <span>Safety Score: <b>${score}/100</b></span><br/>
            <small>Center: ${centerLat}, ${centerLng}</small>
          </div>`
        );
        gridInfoWindow.setPosition({ lat: lat + step / 2, lng: lng + step / 2 });
        gridInfoWindow.open(safetyMap);
      });

      gridRectangles.push(rect);
      count++;
    }
  }

  statusEl.textContent = `Showing ${count} safety grid cells (Zoom ${zoom})`;
}

function centerOnUserLocation() {
  if (!navigator.geolocation || !safetyMap) return;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      userLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      safetyMap.setCenter(userLocation);
      safetyMap.setZoom(14);

      if (userMarker) userMarker.setMap(null);
      userMarker = new google.maps.Marker({
        position: userLocation,
        map: safetyMap,
        title: "Your Current Location",
      });
    },
    () => {
      // Keep world view if geolocation permission is denied
    }
  );
}

function initSafetyGoogleMap() {
  const mapEl = document.getElementById("google-map");
  if (!mapEl) return;

  if (typeof google === "undefined" || !google.maps) {
    mapEl.innerHTML =
      '<div style="padding:32px;text-align:center;color:#fca5a5;">Google Maps failed to load. Check your API key or internet connection.</div>';
    return;
  }

  if (safetyMap) {
    google.maps.event.trigger(safetyMap, "resize");
    renderSafetyGrid();
    return;
  }

  safetyMap = new google.maps.Map(mapEl, {
    center: { lat: 20.5937, lng: 78.9629 },
    zoom: 3,
    mapTypeControl: true,
    streetViewControl: true,
    fullscreenControl: true,
  });

  gridInfoWindow = new google.maps.InfoWindow();
  directionsService = new google.maps.DirectionsService();
  directionsRenderer = new google.maps.DirectionsRenderer({
    map: safetyMap,
    polylineOptions: { strokeColor: "#14b8a6", strokeWeight: 5 },
  });

  if (google.maps.places) {
    new google.maps.places.Autocomplete(document.getElementById("route-origin"));
    new google.maps.places.Autocomplete(document.getElementById("route-dest"));
  }

  safetyMap.addListener("idle", renderSafetyGrid);
  centerOnUserLocation();

  document.getElementById("my-location-btn").addEventListener("click", centerOnUserLocation);

  document.getElementById("toggle-grid-btn").addEventListener("click", (e) => {
    gridEnabled = !gridEnabled;
    e.target.textContent = gridEnabled ? "Grid: ON" : "Grid: OFF";
    renderSafetyGrid();
  });

  document.getElementById("find-route-btn").addEventListener("click", () => {
    clearAlert();
    const originVal = document.getElementById("route-origin").value.trim();
    const destVal = document.getElementById("route-dest").value.trim();
    if (!destVal) {
      return showAlert("Please enter a destination to find a safe route.", "warning");
    }

    const origin = originVal || userLocation;
    if (!origin) {
      return showAlert("Enter a start location or allow My Location access.", "warning");
    }

    directionsService.route(
      {
        origin,
        destination: destVal,
        travelMode: google.maps.TravelMode.WALKING,
      },
      (result, status) => {
        if (status === "OK") {
          directionsRenderer.setDirections(result);
        } else {
          showAlert(`Could not calculate route (${status}). Try a more specific address.`, "warning");
        }
      }
    );
  });
}
