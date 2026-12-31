const $ = (id) => document.getElementById(id);
const setStatus = (t) => { $("status").textContent = t || ""; };
let tab = null;

function collectFromPage() {
  const out = [];
  const add = (u, kind) => {
    if (!u) return;
    try { u = new URL(u, location.href).href; } catch { return; }
    if (!/^https?:/.test(u)) return;
    out.push({ url: u, kind });
  };
  document.querySelectorAll("video, audio").forEach(v => {
    add(v.currentSrc || v.src, v.tagName.toLowerCase());
    v.querySelectorAll("source").forEach(s => add(s.src, "source"));
  });
  const EMBED = /(youtube\.com\/embed|youtube-nocookie\.com\/embed|player\.vimeo\.com|dailymotion\.com\/embed|facebook\.com\/plugins\/video|player\.twitch\.tv|streamable\.com|rumble\.com\/embed|tiktok\.com\/embed)/i;
  document.querySelectorAll("iframe[src]").forEach(f => { if (EMBED.test(f.src)) add(f.src, "embed"); });
  const FILE = /\.(mp4|webm|mkv|mov|m4v|m3u8|mpd|flv|mp3|m4a)(\?|#|$)/i;
  document.querySelectorAll("a[href]").forEach(a => { if (FILE.test(a.href)) add(a.href, "link"); });
  document.querySelectorAll('meta[property="og:video"], meta[property="og:video:url"], meta[property="og:video:secure_url"]')
    .forEach(m => add(m.content, "og"));
  return out;
}

async function start(url, quality, title, thumb) {
  setStatus("");
  try { await send({ type: "download", url, opts: { referer: tab.url, title, thumb, quality } }); }
  catch (e) { setStatus(friendlyError(e)); }
}

async function loadFormats(url) {
  $("formats").replaceChildren(el("div", "empty", "جارٍ قراءة الجودات المتاحة…"));
  try {
    const r = await send({ type: "formats", urls: [url] });
    if (r.title) $("title").textContent = r.title;
    $("formats").replaceChildren(qualityList(r, (q) => start(url, q, r.title, r.thumb)));
  } catch (e) { $("formats").replaceChildren(el("div", "empty", friendlyError(e))); }
}

async function loadOthers() {
  const seen = new Set([tab.url]), found = [];
  const push = (x) => { if (!seen.has(x.url)) { seen.add(x.url); found.push(x); } };
  try { (await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: collectFromPage })).forEach(r => (r.result || []).forEach(push)); } catch { /* صفحة محمية */ }
  const k = "tab_" + tab.id;
  ((await chrome.storage.session.get(k))[k] || []).forEach(push);
  $("othersBox").hidden = !found.length;
  $("others").replaceChildren(...found.map(x => {
    const u = new URL(x.url), row = el("div", "det"), name = el("span", null, decodeURIComponent(u.pathname.split("/").pop() || u.hostname).slice(0, 80));
    name.title = x.url; name.dir = "auto";
    row.append(name, iconButton("down", "تحميل", () => start(x.url, "best", tab.title, "")));
    return row;
  }));
}

(async () => {
  $("notice").textContent = NOTICE;
  $("dash").addEventListener("click", () => { chrome.tabs.create({ url: "dashboard.html" }); window.close(); });
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  watchJobs((jobs, err) => { renderJobs($("jobs"), jobs.slice(0, 3), "لا توجد تحميلات بعد.", setStatus); setStatus(err); });
  const s = await getSettings();
  $("pageButtons").checked = s.pageButtons;
  $("pageButtons").addEventListener("change", (e) => chrome.storage.sync.set({ pageButtons: e.target.checked }));
  $("title").textContent = tab.title || "";
  if (!/^https?:/.test(tab.url || "")) { $("siteRow").hidden = true; $("formats").replaceChildren(el("div", "empty", "افتح صفحة فيها فيديو أو صوت لتظهر الجودات هنا.")); return; }
  const host = new URL(tab.url).hostname;
  $("siteLabel").textContent = "إظهارها في " + host;
  $("siteOn").checked = !s.hiddenSites.includes(host);
  $("siteOn").addEventListener("change", async (e) => {
    const { hiddenSites } = await getSettings();
    chrome.storage.sync.set({ hiddenSites: e.target.checked ? hiddenSites.filter(h => h !== host) : [...new Set([...hiddenSites, host])] });
  });
  loadFormats(tab.url);
  loadOthers();
})();
