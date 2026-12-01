const { initializeApp } = require("firebase/app");
const { getFirestore, doc, getDoc, setDoc, updateDoc } = require("firebase/firestore");

// Firebase configuration (project: safety-de698)
const firebaseConfig = {
  apiKey: "AIzaSyBLJ9VBIK9wXHETxVB3y2s0txWtbfUR8uo",
  authDomain: "safety-de698.firebaseapp.com",
  projectId: "safety-de698",
  storageBucket: "safety-de698.firebasestorage.app",
  messagingSenderId: "1086257921900",
  appId: "1:1086257921900:web:40989da923884ca00c3d49",
  measurementId: "G-W8JE0WEHXL",
};

const firebaseApp = initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp);

// In-memory fallback cache in case Firestore is offline or blocked
const fallbackUsers = new Map();
const FIRESTORE_TIMEOUT_MS = 4000;

function withTimeout(promise, ms = FIRESTORE_TIMEOUT_MS) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("Firestore request timed out")), ms)),
  ]);
}

async function getUser(email) {
  try {
    const snap = await withTimeout(getDoc(doc(db, "users", email)));
    if (snap.exists()) {
      const data = snap.data();
      fallbackUsers.set(email, data);
      return data;
    }
    return fallbackUsers.get(email) || null;
  } catch (err) {
    console.warn("[Firestore getUser fallback]", err.message);
    return fallbackUsers.get(email) || null;
  }
}

async function setUser(email, data) {
  fallbackUsers.set(email, data);
  try {
    await withTimeout(setDoc(doc(db, "users", email), data));
  } catch (err) {
    console.warn("[Firestore setUser fallback]", err.message);
  }
}

async function updateUser(email, fields) {
  const existing = fallbackUsers.get(email) || {};
  const merged = { ...existing, ...fields };
  fallbackUsers.set(email, merged);
  try {
    await withTimeout(updateDoc(doc(db, "users", email), fields));
  } catch (err) {
    console.warn("[Firestore updateUser fallback]", err.message);
  }
}

module.exports = { firebaseApp, db, getUser, setUser, updateUser };
