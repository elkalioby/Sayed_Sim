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
        <div class="topbar-top">
          <div class="brand">
            <span>نظام الشرائح</span>
          </div>
          <div class="user-area">
            <span class="user-pill">👤 ${escapeHtml(user.name || user.username)}</span>
            <button class="btn-logout" id="logoutBtn" type="button">خروج</button>
          </div>
        </div>
        <nav class="nav-links">${linksHtml}</nav>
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

export function extractCleanApiKey(rawInput) {
  const str = String(rawInput || "").trim();
  const match = str.match(/AIza[0-9A-Za-z\-_]{30,45}/);
  return match ? match[0] : str;
}

export async function getGeminiApiKey() {
  const snap = await get(ref(db, "settings/geminiApiKey"));
  return snap.exists() ? extractCleanApiKey(snap.val()) : "";
}

async function fileToResizedJpegBase64(file, maxDim = 1600) {
  const objUrl = URL.createObjectURL(file);
  try {
    const imgEl = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = objUrl;
    });
    let w = imgEl.naturalWidth || imgEl.width;
    let h = imgEl.naturalHeight || imgEl.height;
    if (w > maxDim || h > maxDim) {
      const ratio = Math.min(maxDim / w, maxDim / h);
      w = Math.round(w * ratio);
      h = Math.round(h * ratio);
    }
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d").drawImage(imgEl, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.88).split(",")[1];
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

async function discoverAvailableFlashModels(apiKeyToUse) {
  try {
    const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKeyToUse)}`);
    if (!resp.ok) return [];
    const data = await resp.json();
    const models = (data.models || [])
      .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
      .map((m) => String(m.name || "").replace(/^models\//, ""))
      .filter((name) => name.includes("gemini") && (name.includes("flash") || name.includes("pro")));

    models.sort((a, b) => {
      const score = (n) => (n.includes("3.5") ? 40 : n.includes("3.0") ? 30 : n.includes("flash") ? 20 : 10);
      return score(b) - score(a);
    });
    return models;
  } catch {
    return [];
  }
}

export async function extractSerialsFromImage(file, apiKey) {
  const cleanKey = extractCleanApiKey(apiKey);
  if (!cleanKey) {
    throw new Error("مفتاح Gemini API فارغ أو غير صحيح");
  }

  const base64Jpeg = await fileToResizedJpegBase64(file, 1600);
  const defaultModels = [
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash",
    "gemini-3.0-flash",
    "gemini-flash-latest",
    "gemini-2.5-flash"
  ];
  const discovered = await discoverAvailableFlashModels(cleanKey);
  const modelsToTry = [...new Set([...defaultModels, ...discovered])];

  const promptText = `Extract ALL SIM card serial numbers (ICCID / numeric barcode serials printed on the SIM card(s)) visible in this image.
Return ONLY the serial numbers, one per line, with NO extra text, NO numbering, NO explanations.`;

  let lastErr = null;
  for (const modelName of modelsToTry) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(cleanKey)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: promptText },
                { inline_data: { mime_type: "image/jpeg", data: base64Jpeg } }
              ]
            }
          ],
          generationConfig: {
            temperature: 0.1
          }
        })
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const errMsg = (errJson.error && errJson.error.message) || `HTTP ${res.status}`;
        const errObj = new Error(errMsg);

        if (res.status === 404 || errMsg.includes("no longer available") || errMsg.includes("not found") || errMsg.includes("not supported")) {
          lastErr = errObj;
          continue;
        }
        if (res.status === 400 || res.status === 403 || errMsg.includes("API_KEY") || errMsg.includes("API key") || errMsg.includes("SERVICE_DISABLED")) {
          throw new Error(`خطأ في مفتاح Gemini: ${errMsg}`);
        }
        lastErr = errObj;
        continue;
      }

      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("\n") || "";
      const serials = text
        .split(/\r?\n/)
        .map((line) => normalizeSerial(line.replace(/[^0-9A-Za-z]/g, "")))
        .filter((s) => s.length >= 6);

      if (serials.length > 0) {
        return [...new Set(serials)];
      }
    } catch (e) {
      lastErr = e;
      if (String(e.message || "").includes("خطأ في مفتاح Gemini")) {
        throw e;
      }
    }
  }

  throw lastErr || new Error("تعذر استخراج السيريالات من الصورة");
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
