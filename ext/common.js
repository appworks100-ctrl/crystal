// إعدادات ودوال مشتركة بين الخلفية والنافذة المنبثقة ولوحة التحكم
const HOST_NAME = "com.local.ytdlp_sender";

// تنويه صاحب الأداة للمستخدمين
const NOTICE = "تنويه للمستخدمين: استخدمه فيما ينفعك و المحتوى الحلال فقط.";

// كروم بوك: لا يستطيع Chrome تشغيل برنامج داخل بيئة Linux، فيكون الاتصال بخادم محلي فيها.
// ملف bridge.json يضيفه المحرك إلى نسخة كروم بوك وحدها، وغيابه يعني نسخة ويندوز.
const bridgeReady = fetch(chrome.runtime.getURL("bridge.json")).then(r => r.json()).catch(() => null);
// إعدادات مرتبطة بالجهاز لا يجوز أن تختلط بإعدادات ويندوز المتزامنة عبر حساب Google
const settingKey = (bridge, k) => (bridge && { folder: "crosFolder", extraArgs: "crosArgs" }[k]) || k;

const DEFAULT_SETTINGS = {
  quality: "best",      // best | 2160 | 1440 | 1080 | 720 | 480 | 360 | audio | m4a
  folder: "",           // فارغ = مجلد التنزيلات\Crystal
  noPlaylist: true,     // تحميل الفيديو فقط وليس القائمة كاملة
  autoUpdate: true,     // تحديث محرك التحميل تلقائياً (مرة يومياً كحد أقصى)
  extraArgs: "",        // خيارات إضافية لـ yt-dlp (للمتقدمين)
  pageButtons: true,    // أزرار التحميل بجانب الوسائط في الصفحات
  hiddenSites: []       // مواقع لا تظهر فيها الأزرار
};

const QUALITY_LABELS = {
  best: "أفضل جودة",
  "2160": "4K (2160p)",
  "1440": "1440p",
  "1080": "1080p",
  "720": "720p",
  "480": "480p",
  "360": "360p",
  audio: "صوت MP3",
  m4a: "صوت M4A"
};

const ACTIVE_STATES = new Set(["queued", "updating", "starting", "downloading", "processing"]);
const PHASE = { video: "تحميل الصورة", audio: "تحميل الصوت", file: "تحميل" };

async function getSettings() {
  const s = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  const out = { ...DEFAULT_SETTINGS, ...s };
  if (await bridgeReady) {
    const c = await chrome.storage.sync.get({ crosFolder: "", crosArgs: "" });
    out.folder = c.crosFolder; out.extraArgs = c.crosArgs;
  }
  return out;
}

function formatBytes(n) {
  if (!n || !isFinite(n)) return "";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return (i >= 2 ? n.toFixed(n < 10 ? 1 : 0) : Math.round(n)) + " " + u[i];
}

function formatEta(s) {
  if (s == null || !isFinite(s)) return "";
  s = Math.round(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(sec).padStart(2, "0");
}

function friendlyError(e) {
  const m = String((e && e.message) || e || "");
  if (/native messaging host not found|Specified native/i.test(m))
    return "محرك التحميل غير مثبّت على هذا الجهاز. شغّل CrystalSetup.exe ثم أعد المحاولة.";
  if (/crystal bridge down/.test(m)) return "محرك التحميل متوقف. افتح «كريستال» من قائمة تطبيقات Chromebook، ثم أعد المحاولة.";
  if (/crystal bridge denied/.test(m)) return "الإضافة لا تطابق المحرك المثبّت. افتح «كريستال» من قائمة التطبيقات وأعد تنزيل الإضافة.";
  if (/crystal delivery failed/.test(m)) return "اكتمل التحميل لكن تعذر نقل الملف إلى مجلد التنزيلات. تأكد من وجود مساحة كافية ثم أعد المحاولة.";
  if (/forbidden|Native host has exited|disconnected|Error when communicating/i.test(m))
    return "توقف محرك التحميل. أعد تشغيل CrystalSetup.exe لإصلاحه.";
  if (/DRM/i.test(m)) return "هذا المحتوى محمي بحقوق رقمية (DRM) ولا يمكن تحميله.";
  if (/Unsupported URL|no media found|No video|no formats/i.test(m)) return "لم يُعثر على فيديو أو صوت قابل للتحميل هنا. شغّل المقطع أولاً ثم أعد المحاولة.";
  if (/not a bot|HTTP Error 429/i.test(m)) return "الموقع يطلب التحقق من أنك لست روبوتاً. انتظر قليلاً ثم أعد المحاولة، أو أضف ملف كوكيز في الخيارات الإضافية.";
  if (/log ?in|sign in|cookies|private|registered users/i.test(m)) return "هذا المحتوى خاص أو يحتاج تسجيل دخول.";
  if (/timed out|timeout/i.test(m)) return "استغرق الموقع وقتاً طويلاً ولم يرد. أعد المحاولة.";
  if (/getaddrinfo|resolve host|unreachable|Connection refused/i.test(m)) return "تعذر الاتصال بالموقع. تحقق من الإنترنت.";
  if (/HTTP Error 403/i.test(m)) return "رفض الموقع طلب التحميل (403). أعد تحميل الصفحة ثم حاول مجدداً.";
  if (/stopped unexpectedly/i.test(m)) return "توقف التحميل فجأة.";
  return m || "خطأ غير معروف";
}

function statusText(j) {
  switch (j.status) {
    case "queued": return "في الانتظار";
    case "updating": return "فحص تحديث المحرك";
    case "starting": return "جارٍ التحضير";
    case "downloading": return PHASE[j.phase] || "تحميل";
    case "processing": return j.phase === "Moving" ? "نقل الملف إلى التنزيلات" : "دمج ومعالجة الملف";
    case "done": return "اكتمل";
    case "canceled": return "أُلغي";
    case "error": return friendlyError(j.error);
    default: return j.status;
  }
}

// الصفوف التي تعرضها كل القوائم من نتيجة جلب الجودات
function qualityRows(r) {
  const rows = [];
  const size = (q) => (q && q.size ? (q.approx ? "≈ " : "") + formatBytes(q.size) : "");
  for (const q of r.qualities || []) {
    rows.push({
      value: q.value, kind: "video", size: size(q),
      label: q.label + "p" + (q.fps >= 50 ? q.fps : ""),
      tag: q.label >= 2160 ? "4K" : q.label >= 1440 ? "2K" : q.label >= 1080 ? "Full HD" : q.label >= 720 ? "HD" : ""
    });
  }
  if (!rows.length && r.hasVideo) rows.push({ value: "best", kind: "video", label: "الفيديو الأصلي", size: "", tag: "" });
  rows.push({ value: "audio", kind: "audio", label: "صوت MP3", size: "", tag: "" });
  rows.push({ value: "m4a", kind: "audio", label: "صوت M4A", size: size(r.audio), tag: "" });
  return rows;
}

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

const ICONS = {
  down: "M12 4v11m0 0 5-5m-5 5-5-5M5 20h14", folder: "M3 7V5h6l2 2h10v12H3z", play: "M8 5v14l11-7z",
  x: "M6 6l12 12M18 6 6 18", retry: "M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5", gear: "M4 7h10m4 0h2M4 17h2m4 0h10M14 4.5v5M10 14.5v5",
  pulse: "M3 12h4l3-7 4 14 3-7h4", video: "M4 6h16v12H4zM10 9.5v5l4-2.5z", audio: "M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z"
};
function icon(name) {
  const NS = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(NS, "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ic"); s.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(NS, "path"); p.setAttribute("d", ICONS[name]); s.appendChild(p);
  return s;
}
function iconButton(name, label, onClick) {
  const b = el("button", "ib"); b.type = "button"; b.title = label; b.setAttribute("aria-label", label);
  b.appendChild(icon(name)); b.addEventListener("click", onClick); return b;
}

// إرسال طلب للخلفية من صفحات الإضافة
async function send(msg) {
  const r = await chrome.runtime.sendMessage(msg);
  if (r && r.__error) throw new Error(r.__error);
  if (r && r.ok === false) throw new Error(friendlyError(r.error));
  return r;
}
const hostCall = (msg) => send({ type: "host", msg });
