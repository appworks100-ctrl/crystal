// رسم قائمة التحميلات (تستخدمها النافذة المنبثقة ولوحة التحكم)
function renderJobs(box, jobs, emptyText, onError) {
  const run = (msg) => hostCall(msg).catch(e => onError(friendlyError(e)));
  const old = new Map([...box.querySelectorAll(".job")].map(n => [n.dataset.id, n]));
  const nodes = jobs.map(j => {
    let n = old.get(j.id);
    const key = j.status + "|" + j.title + "|" + j.thumb;
    if (!n || n.dataset.key !== key) { // يُعاد البناء عند تغير الحالة فقط حتى لا تضيع نقرة أو تركيز
      n = el("div", "job pane " + j.status); n.dataset.id = j.id; n.dataset.key = key;
      const glyph = () => { const t = el("div", "th"); t.appendChild(icon(["audio", "m4a"].includes(j.quality) ? "audio" : "video")); return t; };
      let th = glyph();
      if (/^https:/.test(j.thumb || "")) { const im = el("img", "th"); im.alt = ""; im.referrerPolicy = "no-referrer"; im.onerror = () => im.replaceWith(glyph()); im.src = j.thumb; th = im; }
      const inn = el("div", "in"), nm = el("div", "nm", j.title || j.url); nm.title = j.file || j.url; nm.dir = "auto";
      const bar = el("div", "bar"); bar.appendChild(el("i"));
      inn.append(nm, bar, el("div", "meta"));
      const acts = el("div", "acts");
      if (ACTIVE_STATES.has(j.status)) acts.append(iconButton("x", "إلغاء", () => run({ action: "cancel", jobId: j.id })));
      else if (j.status === "done") acts.append(iconButton("play", "تشغيل", () => run({ action: "play", jobId: j.id })), iconButton("folder", "فتح المجلد", () => run({ action: "open", jobId: j.id })));
      else acts.append(iconButton("retry", "إعادة المحاولة", () => send({ type: "download", url: j.url, opts: { referer: j.referer, title: j.title, thumb: j.thumb, quality: j.quality, noPlaylist: j.noPlaylist } }).catch(e => onError(friendlyError(e)))));
      n.append(th, inn, acts);
    }
    const active = ACTIVE_STATES.has(j.status), known = j.status === "downloading" && j.percent > 0;
    const bar = n.querySelector(".bar"); bar.hidden = !active;
    bar.classList.toggle("indet", active && !known); bar.firstChild.style.width = known ? j.percent + "%" : "";
    const meta = n.querySelector(".meta"), add = (t, c) => t && meta.appendChild(el("span", c, t));
    meta.textContent = ""; add(statusText(j), "st");
    add(QUALITY_LABELS[j.quality] || j.quality + "p");
    if (j.status === "downloading") { add(Math.floor(j.percent) + "%"); add(j.speed && formatBytes(j.speed) + "/ث"); add(j.eta != null && "متبقي " + formatEta(j.eta)); }
    const size = formatBytes(j.status === "done" ? j.size : j.total); add(size); if (size) meta.lastChild.dir = "ltr";
    return n;
  });
  if (!nodes.length) nodes.push(el("div", "empty", emptyText));
  if (nodes.length !== box.children.length || nodes.some((n, i) => box.children[i] !== n)) box.replaceChildren(...nodes);
}

function qualityList(r, onPick) {
  const box = el("div", "rows");
  for (const q of qualityRows(r)) {
    const b = el("button", "q"); b.type = "button";
    b.append(icon(q.kind), el("b", null, q.label)); if (q.tag) b.append(el("i", null, q.tag)); b.append(el("small", null, q.size));
    b.addEventListener("click", () => onPick(q.value)); box.append(b);
  }
  return box;
}

async function watchJobs(cb) {
  chrome.runtime.connect({ name: "popup" }); // يخبر الخلفية أن تتابع التقدم كل ثانية
  const pull = async () => { const { jobs = [], jobsError = null } = await chrome.storage.session.get(["jobs", "jobsError"]); cb(jobs, jobsError); };
  chrome.storage.session.onChanged.addListener((c) => { if (c.jobs || c.jobsError) pull(); });
  await pull();
}
