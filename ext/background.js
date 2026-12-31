importScripts("common.js", "bridge.js");

// ======================= الاتصال بالبرنامج المساعد =======================
// اتصال واحد دائم أثناء وجود تحميلات أو نافذة مفتوحة، بدل تشغيل البرنامج مع كل طلب.
let port = null;
let seq = 0;
const pending = new Map();

function getPort() {
  if (port) return port;
  port = chrome.runtime.connectNative(HOST_NAME);
  port.onMessage.addListener((m) => {
    const p = m && pending.get(m.id);
    if (p) { pending.delete(m.id); clearTimeout(p.timer); p.resolve(m); }
  });
  port.onDisconnect.addListener(() => {
    const err = new Error((chrome.runtime.lastError && chrome.runtime.lastError.message) || "disconnected");
    for (const p of pending.values()) { clearTimeout(p.timer); p.reject(err); }
    pending.clear();
    port = null;
  });
  return port;
}

async function hostRequest(msg, timeoutMs = 120000) {
  const bridge = await bridgeReady;
  if (bridge) return bridgeRequest(bridge, msg, timeoutMs);
  return new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => { if (pending.delete(id)) reject(new Error("انتهت مهلة الاستجابة")); }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    try { getPort().postMessage({ ...msg, id }); }
    catch (e) { pending.delete(id); clearTimeout(timer); reject(e); }
  });
}

// ======================= متابعة التحميلات =======================
let watchers = 0;          // عدد النوافذ المنبثقة المفتوحة
let pollTimer = null;
let polling = false;

function schedulePoll(ms) {
  if (pollTimer) clearTimeout(pollTimer);
  pollTimer = setTimeout(poll, ms);
}

async function poll() {
  pollTimer = null;
  if (polling) return;
  polling = true;
  let active = false;
  try {
    const r = await hostRequest({ action: "status" });
    const jobs = (r && r.jobs) || [];
    if (await bridgeReady) await deliverFinished(jobs, r.files || {});
    const prev = (await chrome.storage.session.get("jobs")).jobs || [];
    const prevMap = new Map(prev.map(j => [j.id, j]));
    for (const j of jobs) {
      const old = prevMap.get(j.id);
      if (old && ACTIVE_STATES.has(old.status)) {
        if (j.status === "done") notify(j.id, "اكتمل التحميل ✓", j.title || j.url, true);
        else if (j.status === "error") notify(j.id, "فشل التحميل", (j.title ? j.title + "\n" : "") + friendlyError(j.error), false);
      }
    }
    await chrome.storage.session.set({ jobs, jobsError: null });
    active = jobs.some(j => ACTIVE_STATES.has(j.status));
    updateBadge(jobs);
  } catch (e) {
    await chrome.storage.session.set({ jobsError: friendlyError(e) });
  } finally {
    polling = false;
  }
  if (active || watchers > 0) schedulePoll(1000);
  else if (port && !pending.size) { try { port.disconnect(); } catch {} port = null; }
  else if (port) schedulePoll(5000);
}

function updateBadge(jobs) {
  const act = jobs.filter(j => ACTIVE_STATES.has(j.status));
  if (!act.length) { chrome.action.setBadgeText({ text: "" }); return; }
  chrome.action.setBadgeBackgroundColor({ color: "#0b7fa3" });
  const p = act[0].percent;
  chrome.action.setBadgeText({ text: act.length > 1 ? String(act.length) : (p ? Math.floor(p) + "%" : "…") });
}

function notify(id, title, message, clickable) {
  chrome.notifications.create("job:" + id, {
    type: "basic", iconUrl: "icons/icon128.png", title, message: String(message).slice(0, 250),
    contextMessage: clickable ? "اضغط لفتح الملف" : ""
  });
}

chrome.notifications.onClicked.addListener((nid) => {
  if (nid.startsWith("job:")) hostRequest({ action: "open", jobId: nid.slice(4) }).catch(() => {});
  chrome.notifications.clear(nid);
});

async function startDownload(url, opts = {}) {
  if (!/^https?:/i.test(url || "")) throw new Error("رابط غير صالح");
  const s = await getSettings();
  const r = await hostRequest({
    action: "download",
    url,
    referer: opts.referer || "",
    title: opts.title || "",
    thumb: opts.thumb || "",
    name: MANIFEST_RE.test(url) ? opts.title || "" : "", // بث مجزأ: اسمه الداخلي مثل master لا يفيد
    quality: opts.quality || s.quality,
    folder: s.folder,
    noPlaylist: opts.noPlaylist ?? s.noPlaylist,
    extraArgs: s.extraArgs,
    autoUpdate: s.autoUpdate
  });
  schedulePoll(200);
  return r;
}

// ======================= الجودات المتاحة =======================
// يجرب الروابط المرشحة بالترتيب ويعيد أول رابط يستطيع المحرك قراءته.
const fmtCache = new Map();

async function getFormats(urls, referer) {
  const { extraArgs } = await getSettings();
  let error = "";
  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    const hit = fmtCache.get(url);
    if (hit && Date.now() - hit.t < 600000) return { ...hit.r, url, index: i, total: urls.length };
    const r = await hostRequest({ action: "formats", url, referer: referer || "", extraArgs });
    if (!pollTimer) schedulePoll(5000); // يغلق الاتصال لاحقاً إن لم يعد مطلوباً
    if (r.ok) {
      if (fmtCache.size > 100) fmtCache.clear();
      fmtCache.set(url, { t: Date.now(), r });
      return { ...r, url, index: i, total: urls.length };
    }
    error = error || r.error;
  }
  return { ok: false, error: friendlyError(error || "no media found") };
}

async function sniffedFor(tabId, frameId) {
  const k = keyFor(tabId);
  const all = (await chrome.storage.session.get(k))[k] || [];
  return all.filter(x => x.frameId === frameId).concat(all.filter(x => x.frameId !== frameId));
}

// ======================= الرسائل =======================
// ما يُسمح به لأزرار الصفحات محدود، أما صفحات الإضافة نفسها فتصل إلى كل الأوامر.
async function fromPage(m, sender) {
  const tab = sender.tab;
  const valid = (u) => typeof u === "string" && u.length < 8000 && /^https?:/i.test(u);
  if (m.type === "formats") {
    let urls = (m.urls || []).filter(valid);
    if (m.sniff) {
      const own = new Set((m.others || []).filter(valid)); // ملفات مشغلات أخرى ظاهرة لها أزرارها
      const seen = (await sniffedFor(tab.id, sender.frameId)).map(x => x.url).filter(u => !own.has(u));
      const streams = seen.filter(u => MANIFEST_RE.test(u)).reverse(); // الأقدم أولاً: القائمة الرئيسية تُطلب قبل قوائم الجودات
      // مشغل يبث عبر MSE: رابط البث أدق من الصفحة كلها
      urls = [...new Set(m.stream ? [...streams, ...urls, ...seen] : [...urls, ...streams, ...seen])];
    }
    const from = m.from || 0;
    const r = await getFormats(urls.slice(from, from + 5), tab.url);
    return { ...r, index: from + (r.index || 0), total: urls.length };
  }
  if (m.type === "download") {
    if (!valid(m.url)) throw new Error("رابط غير صالح");
    const o = m.opts || {};
    return startDownload(m.url, { referer: tab.url, quality: String(o.quality || ""), title: String(o.title || "").slice(0, 300), thumb: valid(o.thumb) ? o.thumb : "" });
  }
  if (m.type === "job") {
    const { jobs = [] } = await chrome.storage.session.get("jobs");
    const j = jobs.find(x => x.id === m.id);
    if (!pollTimer && !polling && j && ACTIVE_STATES.has(j.status)) schedulePoll(0); // استؤنفت الخلفية بعد إيقافها
    return { ok: true, job: j ? { status: j.status, percent: j.percent, speed: j.speed, eta: j.eta, phase: j.phase, error: j.error } : null };
  }
  if (["cancel", "play", "open"].includes(m.type)) {
    const r = await hostRequest({ action: m.type, jobId: String(m.id) });
    schedulePoll(100);
    return r;
  }
  if (m.type === "sniffCount") return { ok: true, count: (await sniffedFor(tab.id, 0)).length };
  if (m.type === "dashboard") { await openDashboard(); return { ok: true }; }
  throw new Error("طلب غير معروف");
}

async function fromExtension(m) {
  if (m.type === "host") {
    const r = await hostRequest(m.msg);
    if (["cancel", "clear"].includes(m.msg.action)) schedulePoll(100);
    return r;
  }
  if (m.type === "download") return startDownload(m.url, m.opts);
  if (m.type === "formats") return getFormats(m.urls, m.referer);
  if (m.type === "checkUpgrade") { checkUpgrade(); return { ok: true }; }
  throw new Error("طلب غير معروف");
}

async function openDashboard(hash = "") {
  await chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") + hash });
}

chrome.runtime.onMessage.addListener((m, sender, sendResponse) => {
  const own = (sender.url || "").startsWith(chrome.runtime.getURL(""));
  (own ? fromExtension(m) : fromPage(m, sender)).then(sendResponse, (e) => sendResponse({ __error: friendlyError(e) }));
  return true;
});

chrome.runtime.onConnect.addListener((p) => {
  if (p.name !== "popup") return;
  watchers++;
  schedulePoll(0);
  p.onDisconnect.addListener(() => { watchers = Math.max(0, watchers - 1); });
});

// استئناف المتابعة عند تشغيل المتصفح (التحميلات تستمر حتى لو أُغلق Chrome)
chrome.runtime.onStartup.addListener(() => { schedulePoll(2000); checkUpgrade(); });

// ======================= التفعيل والترقية =======================
chrome.runtime.onInstalled.addListener(async (d) => {
  const firstRun = d.reason === "install" || (d.reason === "update" && parseInt(d.previousVersion) < 3);
  // الصفحات المفتوحة مسبقاً تحصل على الأزرار فوراً دون إعادة تحميلها
  for (const t of await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] }))
    chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, files: ["content.js"] }).catch(() => {});
  checkUpgrade(); // يخبر المثبّت أيضاً أن الإضافة مفعّلة
  if (firstRun) await openDashboard("#welcome");
});

// بعد تشغيل مثبّت أحدث تتغير ملفات الإضافة على القرص، فتعيد تحميل نفسها مرة واحدة.
async function checkUpgrade() {
  try {
    const { extVersion } = await hostRequest({ action: "hello" });
    schedulePoll(5000);
    const { reloadedFor } = await chrome.storage.local.get("reloadedFor");
    if (await bridgeReady) return; // تُحدَّث يدوياً من صفحة كريستال، انظر bridge.js
    if (extVersion && extVersion !== chrome.runtime.getManifest().version && reloadedFor !== extVersion) {
      await chrome.storage.local.set({ reloadedFor: extVersion });
      chrome.runtime.reload();
    }
  } catch { /* المحرك غير مثبّت بعد */ }
}

// ======================= التقاط روابط الفيديو التي تحمّلها الصفحة =======================
const MEDIA_RE = /\.(m3u8|mpd|mp4|webm|mkv|mov|m4v|flv|f4v|mp3|m4a|ogg|opus|wav|flac)(\?|#|$)/i;
const MANIFEST_RE = /\.(m3u8|mpd)(\?|#|$)/i;
const SKIP_HOST_RE = /(^|\.)(googlevideo\.com|doubleclick\.net|googlesyndication\.com)$/i;
const MAX_PER_TAB = 40;
const keyFor = (tabId) => "tab_" + tabId;

// الطلبات تصل متزامنة، فتُسجَّل بالتتابع حتى لا يمحو أحدها الآخر
let sniffQueue = Promise.resolve();
const addSniffed = (...a) => (sniffQueue = sniffQueue.then(() => storeSniffed(...a)).catch(() => {}));

async function storeSniffed(tabId, frameId, url, type) {
  if (tabId < 0) return;
  let u;
  try { u = new URL(url); } catch { return; }
  if (!/^https?:$/.test(u.protocol) || SKIP_HOST_RE.test(u.hostname)) return;
  const path = u.pathname.toLowerCase();
  if (/\.(ts|m4s|aac)$/.test(path) || /(seg|chunk|frag)[-_]?\d+/i.test(path)) return;
  const k = keyFor(tabId);
  const data = (await chrome.storage.session.get(k))[k] || [];
  if (data.some(x => x.url === url)) return;
  data.unshift({ url, frameId, kind: (path.match(/\.([a-z0-9]+)$/) || [, type])[1], t: Date.now() });
  if (data.length > MAX_PER_TAB) data.length = MAX_PER_TAB;
  await chrome.storage.session.set({ [k]: data });
}

chrome.webRequest.onBeforeRequest.addListener(
  (d) => { if (d.type === "media" || MEDIA_RE.test(d.url)) addSniffed(d.tabId, d.frameId, d.url, d.type); },
  { urls: ["<all_urls>"], types: ["media", "xmlhttprequest", "other"] }
);
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === "loading" && info.url) chrome.storage.session.remove(keyFor(tabId));
});
chrome.tabs.onRemoved.addListener((tabId) => chrome.storage.session.remove(keyFor(tabId)));

// ======================= قائمة الزر الأيمن =======================
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "ytdlp-page", title: "تحميل فيديو هذه الصفحة", contexts: ["page"] });
    chrome.contextMenus.create({ id: "ytdlp-link", title: "تحميل هذا الرابط", contexts: ["link"] });
    chrome.contextMenus.create({ id: "ytdlp-media", title: "تحميل هذا المقطع", contexts: ["video", "audio"] });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  let url = info.pageUrl;
  if (info.menuItemId === "ytdlp-link") url = info.linkUrl;
  if (info.menuItemId === "ytdlp-media") url = info.srcUrl && !info.srcUrl.startsWith("blob:") ? info.srcUrl : info.pageUrl;
  try {
    const r = await startDownload(url, { referer: tab && tab.url, title: info.menuItemId === "ytdlp-page" && tab ? tab.title : "" });
    if (!r || !r.ok) notify("err" + Date.now(), "تعذر بدء التحميل", (r && r.error) || "خطأ غير معروف", false);
  } catch (e) {
    notify("err" + Date.now(), "تعذر بدء التحميل", friendlyError(e), false);
  }
});
