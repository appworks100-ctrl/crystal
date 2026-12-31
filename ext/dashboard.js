const $ = (id) => document.getElementById(id);
let toastTimer;
function toast(t) { $("toast").textContent = t || ""; clearTimeout(toastTimer); toastTimer = setTimeout(() => ($("toast").textContent = ""), 5000); }
const oops = (e) => toast(friendlyError(e));

function show(view) {
  if (!["downloads", "settings", "system"].includes(view)) view = "downloads";
  for (const m of document.querySelectorAll("main")) m.hidden = m.id !== view;
  for (const b of document.querySelectorAll("nav button")) b.dataset.view === view ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
}
document.querySelectorAll("nav button").forEach(b => b.addEventListener("click", () => { location.hash = b.dataset.view; }));
addEventListener("hashchange", () => show(location.hash.slice(1)));

// ---------------- التحميلات ----------------
watchJobs((jobs, err) => {
  renderJobs($("jobs"), jobs, "لا توجد تحميلات بعد. الصق رابطاً في الأعلى، أو اضغط زر «تحميل» بجانب أي فيديو.", toast);
  const act = jobs.filter(j => ACTIVE_STATES.has(j.status)), done = jobs.filter(j => j.status === "done");
  $("sActive").textContent = act.length;
  $("sSpeed").textContent = act.length ? (formatBytes(act.reduce((s, j) => s + (j.speed || 0), 0)) || "0") + "/ث" : "-";
  $("sDone").textContent = done.length;
  $("sSize").textContent = formatBytes(done.reduce((s, j) => s + (j.size || 0), 0)) || "-";
  if (err) toast(err);
});

$("addForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const url = $("url").value.trim(), box = $("found");
  $("fetch").disabled = true; box.hidden = false; box.replaceChildren(el("div", null, "جارٍ قراءة الجودات المتاحة…"));
  try {
    const r = await send({ type: "formats", urls: [url] });
    const h = el("h3", null, r.title || url); h.dir = "auto";
    box.replaceChildren(h, qualityList(r, async (quality) => {
      try { await send({ type: "download", url, opts: { quality, title: r.title, thumb: r.thumb } }); $("url").value = ""; box.hidden = true; } catch (x) { oops(x); }
    }));
  } catch (x) { box.replaceChildren(el("div", "err", friendlyError(x))); }
  $("fetch").disabled = false;
});
$("openFolder").addEventListener("click", async () => hostCall({ action: "open", folder: (await getSettings()).folder }).catch(oops));
$("clear").addEventListener("click", () => hostCall({ action: "clear" }).catch(oops));

// ---------------- الإعدادات (تُحفظ فور تغييرها) ----------------
async function loadSettings() {
  const s = await getSettings();
  if (!$("quality").options.length) for (const [v, t] of Object.entries(QUALITY_LABELS)) $("quality").append(new Option(t, v));
  for (const k of ["quality", "folder", "extraArgs"]) if (document.activeElement !== $(k)) $(k).value = s[k];
  for (const k of ["noPlaylist", "pageButtons", "autoUpdate"]) $(k).checked = s[k];
  $("sites").replaceChildren(...(s.hiddenSites.length ? s.hiddenSites.map(h => {
    const row = el("div", "site"); row.append(el("span", null, h), iconButton("x", "إظهار الأزرار في " + h, () => chrome.storage.sync.set({ hiddenSites: s.hiddenSites.filter(x => x !== h) })));
    return row;
  }) : [el("small", null, "لا يوجد. يمكنك إيقافها لموقع معين من أيقونة الأداة في شريط المتصفح.")]));
}
for (const k of ["quality", "folder", "extraArgs"]) $(k).addEventListener("change", async () => { await chrome.storage.sync.set({ [settingKey(await bridgeReady, k)]: $(k).value.trim() }); toast("تم الحفظ"); });
for (const k of ["noPlaylist", "pageButtons", "autoUpdate"]) $(k).addEventListener("change", () => chrome.storage.sync.set({ [k]: $(k).checked }));
chrome.storage.sync.onChanged.addListener(loadSettings);
$("browse").addEventListener("click", async () => {
  $("browse").disabled = true;
  try { const r = await send({ type: "host", msg: { action: "pickFolder", initial: $("folder").value.trim() } }); if (r.folder) { await chrome.storage.sync.set({ folder: r.folder }); toast("تم الحفظ"); } } catch (e) { oops(e); }
  $("browse").disabled = false;
});

// ---------------- حالة الأداة ----------------
async function check() {
  $("check").disabled = $("retryHost").disabled = true;
  const rows = [["الإضافة", chrome.runtime.getManifest().version]];
  try {
    const r = await hostCall({ action: "ping" });
    $("broken").hidden = true;
    if (!await bridgeReady) $("folder").placeholder = r.defaultFolder;
    rows.push(["محرك كريستال", r.hostVersion], ["yt-dlp (التحميل)", r.version], ["ffmpeg (الدمج وتحويل الصوت)", r.ffmpeg && "جاهز"], ["Deno (دعم يوتيوب)", r.deno && "جاهز"]);
  } catch (e) {
    rows.push(["محرك كريستال", ""]);
    $("broken").hidden = false; $("brokenText").textContent = friendlyError(e); $("hello").hidden = true;
  }
  $("sys").replaceChildren(...rows.map(([k, v]) => { const d = el("div"); d.append(el("dt", null, k), el("dd", v ? "ok" : "err", v || "غير موجود")); return d; }));
  $("check").disabled = $("retryHost").disabled = false;
}
$("check").addEventListener("click", check);
$("retryHost").addEventListener("click", check);
$("updateNow").addEventListener("click", async () => {
  $("updateNow").disabled = true; $("out").textContent = "…";
  try { const r = await hostCall({ action: "update" }); $("out").textContent = r.output === "busy" ? "يوجد تحميل جارٍ. أعد المحاولة بعد انتهائه." : r.output; check(); } catch (e) { $("out").textContent = friendlyError(e); }
  $("updateNow").disabled = false;
});

$("notice").textContent = NOTICE;
bridgeReady.then(b => {
  if (!b) return;
  $("browse").hidden = true; $("folder").placeholder = "Crystal";
  $("folderLabel").textContent = "المجلد داخل «التنزيلات»";
});
$("hello").hidden = location.hash !== "#welcome";
$("helloOk").addEventListener("click", () => { $("hello").hidden = true; history.replaceState(null, "", "dashboard.html"); });
show(location.hash.slice(1));
send({ type: "checkUpgrade" }).catch(() => {});
loadSettings();
check();
