import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getDatabase,
  ref,
  get,
  set,
  push,
  update,
  remove,
  onValue
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyDuwUZV71_s22jSvLRx0hWU5ptVhdycqC0",
  authDomain: "sayed-sim.firebaseapp.com",
  databaseURL: "https://sayed-sim-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "sayed-sim",
  storageBucket: "sayed-sim.firebasestorage.app",
  messagingSenderId: "425828290721",
  appId: "1:425828290721:web:036facef9b597829a220e0"
};

export const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);
export { ref, get, set, push, update, remove, onValue };

export const SESSION_KEY = "sayed_sim_user";
export const PAGE_SIZE = 20;

export function getCurrentUser() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

export function saveCurrentUser(user) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(user));
}

export function logoutUser() {
  localStorage.removeItem(SESSION_KEY);
  window.location.href = "login.html";
}

export function requireAuth(pageKey) {
  const user = getCurrentUser();
  if (!user) {
    window.location.href = "login.html";
    return null;
  }
  const pages = user.pages || {};
  if (pageKey && !user.isPrimaryAdmin && !pages[pageKey]) {
    showToast("ليس لديك صلاحية للدخول لهذه الصفحة", "error");
    setTimeout(() => { window.location.href = "index.html"; }, 900);
    return null;
  }
  renderNavbar(user, pageKey);
  return user;
}

export function hasPerm(user, action) {
  if (!user) return false;
  if (user.isPrimaryAdmin) return true;
  return !!(user.permissions && user.permissions[action]);
}

export function renderNavbar(user, activePage) {
  const el = document.getElementById("navbar-root");
  if (!el) return;
  const pages = user.pages || {};
  const canSee = (k) => user.isPrimaryAdmin || !!pages[k];

  const links = [
    { key: "index", href: "index.html", label: "الرئيسية" },
    { key: "registration", href: "registration.html", label: "التسجيل" },
    { key: "warehouse", href: "warehouse.html", label: "المخزن" },
    { key: "dispense", href: "dispense.html", label: "صرف وتعويض" },
    { key: "users", href: "users.html", label: "المستخدمين والإعدادات" }
  ];

  const linksHtml = links
    .filter((l) => canSee(l.key))
    .map((l) => `<a href="${l.href}" class="nav-link ${activePage === l.key ? "active" : ""}">${l.label}</a>`)
    .join("");

  el.innerHTML = `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="brand">
          <span class="brand-badge">SIM</span>
          <span>نظام الشرائح</span>
        </div>
        <nav class="nav-links">${linksHtml}</nav>
        <div class="user-area">
          <span class="user-pill">👤 ${escapeHtml(user.name || user.username)}</span>
          <button class="btn-logout" id="logoutBtn" type="button">خروج</button>
        </div>
      </div>
    </header>
  `;

  const logoutBtn = document.getElementById("logoutBtn");
  if (logoutBtn) logoutBtn.addEventListener("click", logoutUser);
}

export function showToast(message, type = "info") {
  let container = document.getElementById("toast-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "toast-container";
    document.body.appendChild(container);
  }
  const t = document.createElement("div");
  t.className = `toast ${type}`;
  t.textContent = message;
  container.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function formatDateTime(ts) {
  const d = ts ? new Date(ts) : new Date();
  return d.toLocaleString("ar-EG", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export function todayInputDate() {
  const d = new Date();
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().split("T")[0];
}

export function normalizeSerial(s) {
  return String(s || "").replace(/\s+/g, "").trim().toUpperCase();
}

export async function getAllExistingSerials() {
  const existing = new Set();
  const [regSnap, whSnap] = await Promise.all([
    get(ref(db, "registration")),
    get(ref(db, "warehouse"))
  ]);
  const collect = (snap) => {
    if (!snap.exists()) return;
    const data = snap.val();
    Object.values(data).forEach((batch) => {
      if (Array.isArray(batch.serials)) {
        batch.serials.forEach((s) => {
          const val = typeof s === "string" ? s : s?.serial;
          if (val) existing.add(normalizeSerial(val));
        });
      }
    });
  };
  collect(regSnap);
  collect(whSnap);
  return existing;
}

export async function getGeminiApiKey() {
  const snap = await get(ref(db, "settings/geminiApiKey"));
  return snap.exists() ? String(snap.val() || "").trim() : "";
}

export async function extractSerialsFromImage(file, apiKey) {
  const base64 = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  const mimeType = file.type || "image/jpeg";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`;

  const payload = {
    contents: [
      {
        parts: [
          {
            text: "Extract ALL SIM card serial numbers (ICCID / numeric barcode serials printed on the SIM card(s)) visible in this image. Return ONLY the serial numbers, one per line, with NO extra text, NO numbering, NO explanations."
          },
          {
            inline_data: {
              mime_type: mimeType,
              data: base64
            }
          }
        ]
      }
    ]
  };

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error("فشل الاتصال بـ Gemini API: " + errText.slice(0, 140));
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  return text
    .split(/\r?\n/)
    .map((line) => normalizeSerial(line.replace(/[^0-9A-Za-z]/g, "")))
    .filter((s) => s.length >= 6);
}

export async function copyTextToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

export function openWhatsAppWithSerials(serials) {
  if (!serials.length) {
    showToast("اختر سيريالات أولاً", "warning");
    return;
  }
  const message = serials.join("\n");
  const url = `https://wa.me/?text=${encodeURIComponent(message)}`;
  window.open(url, "_blank");
}

export function renderPagination(containerId, currentPage, totalItems, onPageChange) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  if (totalPages <= 1) {
    el.innerHTML = "";
    return;
  }
  el.innerHTML = `
    <button class="btn btn-outline btn-sm" id="${containerId}-prev" ${currentPage <= 1 ? "disabled" : ""}>السابق</button>
    <span>صفحة <b>${currentPage}</b> من <b>${totalPages}</b></span>
    <button class="btn btn-outline btn-sm" id="${containerId}-next" ${currentPage >= totalPages ? "disabled" : ""}>التالي</button>
  `;
  const prev = document.getElementById(`${containerId}-prev`);
  const next = document.getElementById(`${containerId}-next`);
  if (prev) prev.onclick = () => onPageChange(currentPage - 1);
  if (next) next.onclick = () => onPageChange(currentPage + 1);
}
