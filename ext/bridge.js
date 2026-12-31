// نسخة كروم بوك: الاتصال بمحرك التحميل داخل بيئة Linux، ثم نقل الملفات المكتملة إلى مجلد التنزيلات.
let bridgeHost = null; // آخر عنوان نجح الاتصال به
let inFlight = 0, heartbeat = null;

// يوقف Chrome الخلفية بعد 30 ثانية بلا نشاط، وقراءة الجودات قد تستغرق أطول من ذلك
function busy(delta) {
  inFlight += delta;
  if (inFlight && !heartbeat) heartbeat = setInterval(() => chrome.runtime.getPlatformInfo(), 20000);
  if (!inFlight && heartbeat) { clearInterval(heartbeat); heartbeat = null; }
}

async function bridgeRequest(bridge, msg, timeoutMs) {
  if (msg.action === "open" || msg.action === "play") return openLocal(msg);
  const hosts = [...new Set([bridgeHost, ...bridge.hosts].filter(Boolean))];
  busy(1);
  try {
    for (const host of hosts) {
      const base = `http://${host}:${bridge.port}`;
      let r;
      try {
        r = await fetch(base + "/rpc", {
          method: "POST", cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(timeoutMs),
          headers: { "Content-Type": "application/json", "X-Crystal-Token": bridge.token }, body: JSON.stringify(msg)
        });
      } catch (e) {
        if (e.name === "TimeoutError") throw new Error("timed out");
        continue; // لا أحد يستمع على هذا العنوان
      }
      if (r.status === 403) throw new Error("crystal bridge denied");
      if (!r.ok) continue;
      let data;
      try { data = await r.json(); }
      catch (e) { throw new Error(e.name === "TimeoutError" ? "timed out" : "crystal bridge down"); }
      bridgeHost = host;
      return data;
    }
    throw new Error("crystal bridge down");
  } finally { busy(-1); }
}

// ---------------- نقل الملفات المكتملة ----------------
const MAX_TRIES = 3;

function subfolder(s) {
  return String(s || "").replace(/[\\:*?"<>|\s\x00-\x1f]+/g, " ").split("/").map(p => p.trim().replace(/^\.+|\.+$/g, "")).filter(Boolean).join("/") || "Crystal";
}

async function saveFile(base, folder, f) {
  const opts = { url: base + f.path, saveAs: false, conflictAction: "uniquify" };
  try { return await chrome.downloads.download({ ...opts, filename: folder + "/" + f.name }); }
  catch { return chrome.downloads.download(opts); } // اسم لا يقبله Chrome: يُستخدم الاسم الذي يرسله المحرك
}

// تُستدعى مع كل متابعة. يبقى التحميل «قيد المعالجة» في الواجهة حتى يصل ملفه إلى التنزيلات.
async function deliverFinished(jobs, files) {
  const waiting = jobs.filter(j => j.status === "done" && !j.delivered);
  if (!waiting.length) return;
  const bridge = await bridgeReady;
  const { moves = {} } = await chrome.storage.session.get("moves");
  const { folder } = await getSettings();
  for (const j of waiting) {
    const list = files[j.id] || [];
    const m = moves[j.id] = moves[j.id] || { ids: [], tries: 0 };
    let state = "start";
    if (m.ids.length) {
      const items = (await Promise.all(m.ids.map(id => chrome.downloads.search({ id })))).flat();
      if (items.some(d => d.error === "USER_CANCELED")) { // ألغى المستخدم الحفظ من Chrome نفسه
        for (const id of m.ids) await chrome.downloads.cancel(id).catch(() => {});
        await bridgeRequest(bridge, { action: "discard", jobId: j.id }, 20000);
        delete moves[j.id]; j.status = "canceled"; continue;
      }
      state = items.length < m.ids.length || items.some(d => d.state === "interrupted") ? "start"
        : items.every(d => d.state === "complete") ? "complete" : "moving";
    }
    if (state === "complete") {
      const { saved = {} } = await chrome.storage.local.get("saved");
      saved[j.id] = m.ids;
      const alive = new Set(jobs.map(x => x.id));
      await chrome.storage.local.set({ saved: Object.fromEntries(Object.entries(saved).filter(([id]) => alive.has(id))) });
      await bridgeRequest(bridge, { action: "delivered", jobId: j.id }, 20000);
      delete moves[j.id];
      j.delivered = true;
      continue;
    }
    if (state === "start") {
      for (const id of m.ids) await chrome.downloads.cancel(id).catch(() => {});
      m.ids = [];
      if (m.tries >= MAX_TRIES || !list.length) { j.status = "error"; j.error = "crystal delivery failed"; continue; }
      m.tries++;
      try { for (const f of list) m.ids.push(await saveFile(`http://${bridgeHost}:${bridge.port}`, subfolder(folder), f)); }
      catch { for (const id of m.ids) await chrome.downloads.cancel(id).catch(() => {}); m.ids = []; }
      await chrome.storage.session.set({ moves }); // فوراً، حتى لا يُنقل الملف مرتين إن توقفت الخلفية هنا
    }
    j.status = "processing"; j.phase = "Moving"; j.percent = 100;
  }
  await chrome.storage.session.set({ moves });
}

// التشغيل وفتح المجلد يتمان من ChromeOS نفسه لأن الملفات صارت فيه
async function openLocal(msg) {
  if (msg.jobId) {
    const { saved = {} } = await chrome.storage.local.get("saved");
    const ids = saved[msg.jobId] || [];
    const items = (await Promise.all(ids.map(id => chrome.downloads.search({ id })))).flat().filter(d => d.exists !== false && d.state === "complete");
    if (items.length) {
      const id = items[items.length - 1].id;
      if (msg.action === "play") { try { await chrome.downloads.open(id); return { ok: true }; } catch { /* يلزم نقرة مباشرة: يُعرض الملف بدلاً من ذلك */ } }
      chrome.downloads.show(id);
      return { ok: true };
    }
    if (msg.action === "play") return { ok: false, error: "لم يعد الملف في مكانه. ابحث عنه في مجلد التنزيلات." };
  }
  chrome.downloads.showDefaultFolder();
  return { ok: true };
}

bridgeReady.then((bridge) => { if (bridge) schedulePoll(1000); }); // عند كل استيقاظ للخلفية: أكمل نقل ما لم يُنقل

// أيقونة كريستال في قائمة التطبيقات تفتح صفحة المحرك. إن كانت الإضافة مفعّلة وحديثة فلوحة التحكم أنفع.
chrome.tabs.onUpdated.addListener(async (tabId, info) => {
  const bridge = info.url && info.url.includes("/start") && await bridgeReady;
  if (!bridge) return;
  const u = new URL(info.url);
  if (u.pathname !== "/start" || Number(u.port) !== bridge.port || ![...bridge.hosts, "127.0.0.1"].includes(u.hostname)) return;
  const r = await hostRequest({ action: "hello" }).catch(() => null);
  if (r && r.extVersion === chrome.runtime.getManifest().version) chrome.tabs.update(tabId, { url: chrome.runtime.getURL("dashboard.html") });
});
