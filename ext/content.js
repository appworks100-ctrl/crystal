// زر التحميل الكريستالي بجانب كل فيديو أو صوت في الصفحة.
(() => {
  if (window.__crystalDl) return;
  window.__crystalDl = true;

  const isTop = window === window.top;
  const host = location.hostname.replace(/^(www|m|mobile|web)\./, "");
  const DEFAULTS = { pageButtons: true, hiddenSites: [] };

  // ================= معرفة الرابط الصحيح لكل وسيط =================
  // روابط المنشورات في المواقع التي تعرض عدة فيديوهات في صفحة واحدة
  const POST = {
    "youtube.com": /\/watch\?(.*&)?v=[\w-]{11}|\/shorts\/[\w-]{11}/, "youtube-nocookie.com": /\/embed\/[\w-]{11}/,
    "x.com": /\/status\/\d+/, "twitter.com": /\/status\/\d+/,
    "instagram.com": /\/(p|reel|reels|tv)\/[\w-]{5,}/, "facebook.com": /\/videos\/|\/reel\/\d+|\/watch\/?\?(.*&)?v=\d+|\/share\/[vr]\//,
    "tiktok.com": /\/@[^/]+\/video\/\d+/, "reddit.com": /\/comments\/\w+/, "vimeo.com": /vimeo\.com\/(\d+|channels\/[^/]+\/\d+)/,
    "dailymotion.com": /\/video\/\w+/, "twitch.tv": /\/videos\/\d+|\/clip\//, "soundcloud.com": /soundcloud\.com\/[^/]+\/(?!sets\/|tracks|albums|likes)[^/?#]+$/,
    "bilibili.com": /\/video\/BV\w+/, "rumble.com": /\/v\w+-.*\.html/
  };
  // مواقع تُعرض فيها الفيديوهات كصور مصغّرة، فيظهر الزر على الصورة
  const THUMBS = new Set(["youtube.com", "vimeo.com", "dailymotion.com", "twitch.tv", "tiktok.com", "bilibili.com", "rumble.com"]);
  const siteOf = (h) => { h = h.replace(/^(www|m|mobile|web|player|clips|old|new)\./, ""); return POST[h] ? h : Object.keys(POST).find(k => h.endsWith("." + k)); };
  const site = siteOf(host);
  const postRe = POST[site];
  const FILE = /\.(mp4|webm|mkv|mov|m4v|m3u8|mpd|flv|mp3|m4a|ogg|opus|wav|flac)$/i;
  const isHttp = (u) => /^https?:/i.test(u || "");

  function clean(u) {
    try {
      const x = new URL(u, location.href);
      if (site === "youtube.com" && x.pathname === "/watch") return x.origin + "/watch?v=" + x.searchParams.get("v");
      if (site) x.hash = "";
      return x.href;
    } catch { return u; }
  }

  // أقرب رابط منشور يحيط بالفيديو (مفيد في صفحات مثل X وإنستغرام وفيسبوك)
  function nearestPost(node) {
    for (let p = node, i = 0; p && p !== document.body && i < 25; p = p.parentElement || (p.getRootNode().host ?? null), i++) {
      if (p.matches?.("a[href]") && postRe.test(p.href)) return clean(p.href);
      if (i && p.querySelectorAll) for (const a of p.querySelectorAll("a[href]")) if (postRe.test(a.href)) return clean(a.href);
    }
    return null;
  }

  function sourcesOf(item) {
    if (item.type === "thumb" || item.type === "link") return { urls: [clean(item.el.href)] };
    if (item.type === "page") { // مشغل بلا عنصر ظاهر
      const hidden = [...items.keys()].filter(e => e.matches("video, audio")).flatMap(e => [e.currentSrc, e.src]).filter(isHttp);
      return { urls: [...new Set(site ? [clean(location.href), ...hidden] : [...hidden, clean(location.href)])], sniff: true };
    }
    const m = item.el;
    const direct = [m.currentSrc, m.src, ...[...m.querySelectorAll("source")].map(s => s.src)].filter(isHttp);
    const page = clean(location.href);
    if (site) {
      const onPost = postRe.test(location.href);
      const mainPlayer = !m.closest("#video-preview, ytd-video-preview, ytd-rich-item-renderer");
      const urls = onPost && mainPlayer && site !== "x.com" && site !== "twitter.com" ? [page] : [nearestPost(m) || page];
      return { urls: [...new Set([...urls, ...direct])] };
    }
    return { urls: [...new Set([...direct, page])], sniff: true, stream: !direct.length };
  }

  // ================= الواجهة =================
  const css = `
  :host { all: initial }
  * { box-sizing: border-box; margin: 0; font-family: "Segoe UI", Tahoma, "Noto Sans Arabic", sans-serif }
  .gem { position: fixed; top: 0; left: 0; display: flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px 0 10px; border: 0; cursor: pointer; pointer-events: auto;
    direction: rtl; color: #04222e; font-size: 13px; font-weight: 700; line-height: 1; white-space: nowrap; filter: drop-shadow(0 2px 5px rgba(0,25,38,.5));  background: none; opacity: .94; transition: opacity .15s }
  .gem::before { content: ""; position: absolute; inset: 0; z-index: -1; clip-path: polygon(9px 0, calc(100% - 9px) 0, 100% 50%, calc(100% - 9px) 100%, 9px 100%, 0 50%);
    background: linear-gradient(115deg, #fff 0 14%, #b4f3ff 14% 38%, #e8fdff 38% 52%, #7fe2f6 52% 78%, #c9f7ff 78%) }
  .gem:hover, .gem:focus-visible { opacity: 1 } .gem:hover::before { background: linear-gradient(115deg, #fff 0 22%, #d5f9ff 22% 46%, #fff 46% 60%, #a5edfb 60% 84%, #e6fcff 84%) }
  .gem:focus-visible { outline: 2px solid #fff; outline-offset: 2px }
  .gem.s { width: 30px; height: 30px; padding: 0; justify-content: center } .gem.s span { display: none }
  .gem.s::before { clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%) }
  .gem.t { width: 22px; height: 24px } .gem.t svg { width: 13px; height: 13px }
  .gem.s.busy span { display: block; font-size: 10px } .gem.s.busy svg { display: none }
  svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; flex: none }
  .panel { position: fixed; width: 300px; max-height: min(440px, calc(100vh - 16px)); display: flex; flex-direction: column; direction: rtl; text-align: right; pointer-events: auto; color: #eafcff; font-size: 13px; line-height: 1.5;
    background: linear-gradient(150deg, rgba(20,66,84,.93), rgba(6,28,39,.95) 45%, rgba(10,48,62,.94)); backdrop-filter: blur(18px) saturate(1.5); border: 1px solid rgba(190,243,255,.4); border-radius: 14px 4px 14px 4px; box-shadow: 0 16px 40px rgba(0,18,28,.55); overflow: hidden }
  .hd { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid rgba(190,243,255,.16) }
  .hd b { flex: 1; font-size: 13px; font-weight: 600; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere }
  .x { width: 28px; height: 28px; display: grid; place-items: center; border: 0; background: none; color: #a9dbe6; cursor: pointer; border-radius: 6px } .x:hover { background: rgba(190,243,255,.14); color: #fff }
  .bd { overflow-y: auto; padding: 6px; scrollbar-width: thin; scrollbar-color: #3f8da2 transparent }
  .row { display: flex; width: 100%; align-items: center; gap: 9px; min-height: 38px; padding: 6px 10px; border: 0; border-radius: 8px 3px 8px 3px; background: none; color: inherit; font-size: 13px; cursor: pointer; text-align: right }
  .row:hover, .row:focus-visible { background: rgba(120,226,246,.18); outline: none } .row svg { color: #7fe2f6 }
  .row .l { font-weight: 600 } .row .g { font-size: 10px; font-weight: 700; color: #04222e; background: #9beafa; padding: 1px 6px; border-radius: 4px 1px 4px 1px } .row .z { margin-inline-start: auto; color: #a9dbe6; font-size: 12px; direction: ltr }
  .sep { height: 1px; margin: 5px 10px; background: rgba(190,243,255,.16) }
  .msg { padding: 12px 10px; color: #cdeef5 } .err { color: #ffc9b8 }
  .alt { width: 100%; padding: 8px 10px; border: 0; background: none; color: #8fe5f7; font-size: 12px; cursor: pointer; text-align: right; border-radius: 8px } .alt:hover { background: rgba(190,243,255,.1) }
  .sk { height: 30px; margin: 6px 8px; border-radius: 8px 3px 8px 3px; background: linear-gradient(100deg, rgba(190,243,255,.08) 30%, rgba(190,243,255,.26) 50%, rgba(190,243,255,.08) 70%) 0/220% 100%; animation: sh 1.3s linear infinite }
  @keyframes sh { from { background-position: 130% 0 } to { background-position: -90% 0 } }
  .bar { height: 8px; margin: 4px 10px 8px; background: rgba(190,243,255,.16); border-radius: 4px 1px; overflow: hidden } .bar i { display: block; height: 100%; width: 0; background: linear-gradient(90deg, #39c9e6, #d9fbff); transition: width .4s }
  .acts { display: flex; gap: 6px; padding: 4px 8px 8px } .acts button { flex: 1; min-height: 34px; border: 1px solid rgba(190,243,255,.35); border-radius: 8px 3px 8px 3px; background: rgba(120,226,246,.14); color: #eafcff; font-size: 12px; font-weight: 600; cursor: pointer } .acts button:hover { background: rgba(120,226,246,.28) }
  @media (prefers-reduced-motion: reduce) { .sk { animation: none } .bar i { transition: none } }`;

  const D = { down: "M12 4v11m0 0 5-5m-5 5-5-5M5 20h14", x: "M6 6l12 12M18 6 6 18", video: "M4 6h16v12H4zM10 9.5v5l4-2.5z", audio: "M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z" };
  const NS = "http://www.w3.org/2000/svg";
  const svg = (n) => { const s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path"); s.setAttribute("viewBox", "0 0 24 24"); p.setAttribute("d", D[n]); s.append(p); return s; };
  const h = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(k => k != null)); if (tag === "button") e.type = "button"; return e; };

  const root = document.createElement("crystal-downloader");
  root.style.cssText = "position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;pointer-events:none";
  const shadow = root.attachShadow({ mode: "closed" });
  const sheet = new CSSStyleSheet(); sheet.replaceSync(css); shadow.adoptedStyleSheets = [sheet];

  let settings = DEFAULTS, enabled = false, dead = false, panel = null, pagePill = null;
  const items = new Map(); // عنصر الصفحة ← { el, type, btn, job }

  const fmt = (n) => { if (!n) return ""; const u = ["B", "KB", "MB", "GB"]; let i = 0; while (n >= 1024 && i < 3) { n /= 1024; i++; } return (i > 1 && n < 10 ? n.toFixed(1) : Math.round(n)) + " " + u[i]; };

  async function send(msg) {
    let r;
    try { r = await chrome.runtime.sendMessage(msg); }
    catch (e) {
      if (!chrome.runtime?.id) { stop(); throw new Error("تم تحديث الأداة. أعد تحميل الصفحة."); }
      throw e;
    }
    if (r?.__error) throw new Error(r.__error);
    if (r?.ok === false) throw new Error(r.error || "حدث خطأ غير معروف");
    return r;
  }

  // ================= البحث عن الوسائط =================
  function deepMedia(rootNode, out) {
    rootNode.querySelectorAll("video, audio").forEach(m => out.push(m));
    // مشغلات مبنية داخل Shadow DOM
    rootNode.querySelectorAll("*").forEach(n => { if (n.shadowRoot && n !== root) deepMedia(n.shadowRoot, out); });
    return out;
  }

  let deepAt = 0, deepCache = [];
  function scan() {
    const found = new Map();
    if (enabled) {
      if (Date.now() - deepAt > 3000) { deepAt = Date.now(); deepCache = deepMedia(document, []); }
      for (const m of new Set([...document.querySelectorAll("video, audio"), ...deepCache])) if (m.isConnected) found.set(m, "media");
      const seen = new Set();
      for (const a of document.querySelectorAll("a[href]")) {
        if (!isHttp(a.href)) continue;
        let path = ""; try { path = new URL(a.href).pathname; } catch { continue; }
        if (FILE.test(path)) { if (!a.querySelector("video, audio")) found.set(a, "link"); continue; }
        const s = siteOf(a.hostname);
        if (s && THUMBS.has(s) && POST[s].test(a.href) && a.querySelector("img, picture, yt-image, canvas, [style*='background-image']")) {
          const r = a.getBoundingClientRect();
          if (r.width < 110 || r.height < 60) continue;
          const key = clean(a.href) + Math.round(r.left / 20) + ":" + Math.round((r.top + scrollY) / 20);
          if (!seen.has(key)) { seen.add(key); found.set(a, "thumb"); }
        }
        if (found.size > 400) break;
      }
    }
    for (const [node, it] of items) if (!found.has(node) && !(it.job && node.isConnected && enabled)) { it.btn?.remove(); if (panel?.item === it) closePanel(); items.delete(node); }
    for (const [node, type] of found) if (!items.has(node)) items.set(node, { el: node, type });
    layout(true);
    updatePagePill();
  }

  // ================= وضع الأزرار =================
  function makeButton(it) {
    const small = it.type !== "media";
    const b = h("button", "gem" + (small ? " s" : "") + (it.type === "link" ? " t" : ""), svg("down"), h("span", "", "تحميل"));
    b.title = "تحميل"; b.setAttribute("aria-label", "تحميل بكريستال");
    const guard = (e) => { e.stopPropagation(); };
    ["pointerdown", "mousedown", "mouseup", "pointerup", "touchstart", "dblclick"].forEach(n => b.addEventListener(n, guard));
    b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); panel?.item === it ? closePanel() : openPanel(it); });
    it.btn = b; shadow.append(b);
    if (it.job) paint(it);
  }

  // هل الوسيط ظاهر فعلاً عند هذه النقطة، أم مغطى بترويسة ثابتة أو نافذة؟
  function uncovered(node, x, y, r) {
    const top = document.elementsFromPoint(x, y).find(n => n !== root);
    if (!top) return false;
    for (let p = node, i = 0; p && i < 12; p = p.parentElement || p.getRootNode().host, i++) {
      if (p.contains(top)) return true;
      const q = p.getBoundingClientRect();
      if (q.width * q.height > r.width * r.height * 1.6) return p.contains(top);
    }
    return false;
  }

  function layout(full) {
    if (dead) return;
    const W = innerWidth, H = innerHeight, moves = [];
    const off = !enabled || document.fullscreenElement;
    for (const it of items.values()) {
      let pos = null;
      if (!off) {
        // مشغل يوتيوب يخفي عنصر الفيديو قبل بدء التشغيل، فيُعتمد إطار المشغل
        const box = it.type === "media" && it.el.closest(".html5-video-player") || it.el;
        const r = box.getBoundingClientRect();
        const media = it.type === "media", audio = it.el.tagName === "AUDIO";
        const big = it.type === "link" ? r.width > 0 && r.height > 0 : audio ? r.width > 40 && r.height > 15 : r.width >= 110 && r.height >= 60;
        if (big && r.bottom > 0 && r.top < H && r.right > 0 && r.left < W) {
          if (full) it.shown = (box.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true) &&
            uncovered(box, Math.min(Math.max(it.type === "link" || audio ? r.left + r.width / 2 : r.right - 24, 1), W - 1), Math.min(Math.max(it.type === "link" || audio ? r.top + r.height / 2 : r.top + 24, 1), H - 1), r);
          if (it.shown) {
            if (it.type === "link") {
              const rtl = getComputedStyle(it.el).direction === "rtl";
              pos = [rtl ? r.left - 27 : r.right + 5, r.top + Math.min(r.height, 60) / 2 - 12];
            } else if (audio) {
              const bw = it.btn?.offsetWidth || 86; // بجانب المشغل، أو فوقه إن لم يتسع المكان
              pos = r.right + bw + 8 < W ? [r.right + 8, r.top + r.height / 2 - 17] : r.left - bw - 8 > 0 ? [r.left - bw - 8, r.top + r.height / 2 - 17] : [r.right - bw - 8, r.top - 38];
            } else if (media) {
              it.small = r.width < 220;
              const bw = it.btn?.offsetWidth || (it.small ? 30 : 86);
              pos = [r.right - bw - 10, Math.max(r.top + 10, Math.min(8, r.bottom - 50))];
            } else pos = [r.left + 6, r.top + 6];
            pos[0] = Math.min(Math.max(pos[0], 2), W - 24);
          }
        }
      }
      moves.push([it, pos]);
    }
    for (const [it, pos] of moves) {
      if (!pos) { if (it.btn && !it.job) { it.btn.remove(); it.btn = null; } else if (it.btn) it.btn.style.display = "none"; if (panel?.item === it && off) closePanel(); continue; }
      if (!it.btn) makeButton(it);
      if (it.type === "media") it.btn.classList.toggle("s", !!it.small && it.el.tagName !== "AUDIO");
      it.btn.style.display = "";
      it.btn.style.transform = `translate(${Math.round(pos[0])}px, ${Math.round(pos[1])}px)`;
    }
  }

  // صفحات تشغّل الصوت دون عنصر ظاهر (مشغلات مخصصة): زر واحد أسفل الصفحة
  async function updatePagePill() {
    if (!isTop) return;
    let want = false;
    const visible = [...items.values()].some(i => i.btn && i.type === "media");
    if (enabled && !visible && !document.fullscreenElement) {
      const hiddenPlayer = [...items.values()].some(i => i.type === "media" && (i.el.currentSrc || i.el.src));
      try { want = hiddenPlayer || (site && postRe.test(location.href)) || (!document.querySelector("iframe") && (await send({ type: "sniffCount" })).count > 0); } catch { return; }
    }
    if (want && !pagePill && !dead) {
      const it = pagePill = { el: document.documentElement, type: "page" };
      makeButton(it);
      it.btn.classList.remove("s");
      it.btn.style.transform = "none"; it.btn.style.top = "auto"; it.btn.style.left = "16px"; it.btn.style.bottom = "16px";
    } else if (!want && pagePill && !pagePill.job && panel?.item !== pagePill) { pagePill.btn.remove(); pagePill = null; }
  }

  // ================= لوحة الجودات =================
  function closePanel() { panel?.node.remove(); panel = null; }

  function placePanel() {
    const b = panel.item.btn.getBoundingClientRect(), n = panel.node;
    const ph = n.offsetHeight, left = Math.min(Math.max(8, b.right - 300), innerWidth - 308);
    const below = b.bottom + 6 + ph < innerHeight;
    n.style.left = Math.max(8, left) + "px";
    n.style.top = Math.max(8, below ? b.bottom + 6 : b.top - ph - 6 > 8 ? b.top - ph - 6 : innerHeight - ph - 8) + "px";
  }

  function openPanel(it) {
    closePanel();
    const x = h("button", "x", svg("x")); x.title = "إغلاق"; x.setAttribute("aria-label", "إغلاق"); x.addEventListener("click", closePanel);
    const title = h("b", "", "تحميل"), body = h("div", "bd");
    const node = h("div", "panel", h("div", "hd", title, x), body);
    node.setAttribute("role", "dialog"); node.setAttribute("aria-label", "خيارات التحميل");
    ["pointerdown", "mousedown", "mouseup", "click", "dblclick", "wheel", "keydown"].forEach(n => node.addEventListener(n, e => e.stopPropagation()));
    node.addEventListener("keydown", e => { if (e.key === "Escape") { closePanel(); it.btn?.focus(); } });
    panel = { node, item: it, title, body };
    shadow.append(node);
    if (it.job) showJob(it); else loadFormats(it, 0);
  }

  const still = (it, body) => panel?.item === it && panel.body === body;
  function fill(...kids) { panel.live = null; panel.body.replaceChildren(...kids.filter(Boolean)); placePanel(); }

  async function loadFormats(it, from) {
    const { body, title } = panel;
    fill(h("div", "msg", "جارٍ قراءة الجودات المتاحة…"), h("div", "sk"), h("div", "sk"), h("div", "sk"));
    const src = sourcesOf(it);
    let r;
    try { r = await send({ type: "formats", urls: src.urls, sniff: !!src.sniff, stream: !!src.stream, others: [...items.values()].filter(i => i !== it && i.type === "media").map(i => i.el.currentSrc).filter(isHttp), from }); }
    catch (e) {
      if (!still(it, body)) return;
      const retry = h("button", "", "إعادة المحاولة"); retry.addEventListener("click", () => loadFormats(it, 0));
      fill(h("div", "msg err", e.message), h("div", "acts", retry));
      return;
    }
    if (!still(it, body)) return;
    if (/\.(m3u8|mpd)(\?|#|$)/i.test(r.url)) r.title = document.title || r.title;
    title.textContent = r.title || document.title || "تحميل";
    title.title = title.textContent;
    const rows = [];
    const add = (value, kind, label, tag, size) => {
      const row = h("button", "row", svg(kind), h("span", "l", label), tag ? h("span", "g", tag) : null, h("span", "z", size || ""));
      row.addEventListener("click", () => begin(it, r, value));
      rows.push(row);
    };
    const sz = (q) => q?.size ? (q.approx ? "≈ " : "") + fmt(q.size) : "";
    for (const q of r.qualities) add(q.value, "video", q.label + "p" + (q.fps >= 50 ? q.fps : ""), q.label >= 2160 ? "4K" : q.label >= 1440 ? "2K" : q.label >= 1080 ? "Full HD" : q.label >= 720 ? "HD" : "", sz(q));
    const own = it.type === "media" && r.url === it.el.currentSrc && it.el.videoHeight;
    if (!r.qualities.length && r.hasVideo) add("best", "video", "الفيديو الأصلي", own ? Math.min(it.el.videoWidth, it.el.videoHeight) + "p" : "");
    if (rows.length) rows.push(h("div", "sep"));
    add("audio", "audio", "صوت MP3"); add("m4a", "audio", "صوت M4A", "", sz(r.audio));
    if (r.index + 1 < r.total) {
      const alt = h("button", "alt", "ليس المقطع المطلوب؟ جرّب مصدراً آخر"); alt.addEventListener("click", () => loadFormats(it, r.index + 1));
      rows.push(alt);
    }
    fill(...rows);
    rows[0].focus({ preventScroll: true });
  }

  async function begin(it, r, quality) {
    const { body } = panel;
    fill(h("div", "msg", "جارٍ البدء…"));
    try {
      const res = await send({ type: "download", url: r.url, opts: { quality, title: r.title || document.title, thumb: r.thumb } });
      it.job = { id: res.job.id, status: "queued", percent: 0 };
      paint(it); follow(it);
      if (still(it, body)) showJob(it);
    } catch (e) { if (still(it, body)) fill(h("div", "msg err", e.message)); }
  }

  const ACTIVE = ["queued", "updating", "starting", "downloading", "processing"];
  function jobText(j) {
    return { queued: "في الانتظار…", updating: "فحص تحديث المحرك…", starting: "جارٍ التحضير…", processing: "دمج ومعالجة الملف…", done: "اكتمل التحميل", canceled: "أُلغي التحميل" }[j.status] ||
      (j.status === "error" ? "تعذر التحميل. التفاصيل في لوحة التحكم." : (j.phase === "audio" ? "تحميل الصوت " : "تحميل ") + Math.floor(j.percent || 0) + "%" + (j.speed ? " · " + fmt(j.speed) + "/ث" : ""));
  }
  function paint(it) {
    if (!it.btn) return;
    const j = it.job, on = j && ACTIVE.includes(j.status);
    it.btn.classList.toggle("busy", !!on);
    it.btn.querySelector("span").textContent = !j ? "تحميل" : on ? (j.status === "downloading" ? Math.floor(j.percent || 0) + "%" : "…") : j.status === "done" ? "تم" : "تحميل";
  }
  function showJob(it) {
    const j = it.job, on = ACTIVE.includes(j.status), acts = [];
    const act = (label, fn) => { const b = h("button", "", label); b.addEventListener("click", fn); acts.push(b); };
    const quiet = (p) => p.catch(e => { if (panel?.item === it) fill(h("div", "msg err", e.message)); });
    if (on) act("إلغاء", () => quiet(send({ type: "cancel", id: j.id })));
    if (j.status === "done") { act("تشغيل", () => quiet(send({ type: "play", id: j.id }))); act("فتح المجلد", () => quiet(send({ type: "open", id: j.id }))); }
    if (!on) act(j.status === "done" ? "جودة أخرى" : "إعادة المحاولة", () => { it.job = null; paint(it); loadFormats(it, 0); });
    if (j.status === "error") act("لوحة التحكم", () => quiet(send({ type: "dashboard" })));
    const i = h("i"); i.style.width = (on && j.status !== "processing" ? j.percent || 0 : j.status === "error" || j.status === "canceled" ? 0 : 100) + "%";
    const key = j.status;
    if (panel.jobKey === key && panel.live) { panel.live.msg.textContent = jobText(j); panel.live.i.style.width = i.style.width; return; } // لا يُعاد بناء الأزرار كل ثانية
    const msg = h("div", "msg" + (j.status === "error" ? " err" : ""), jobText(j)); msg.setAttribute("role", "status");
    fill(msg, h("div", "bar", i), h("div", "acts", ...acts));
    panel.jobKey = key; panel.live = { msg, i };
  }
  async function follow(it) {
    const id = it.job.id;
    while (!dead && it.job?.id === id) {
      await new Promise(r => setTimeout(r, 1000));
      let r; try { r = await send({ type: "job", id }); } catch { return; }
      if (it.job?.id !== id) return;
      if (r.job) it.job = { id, ...r.job };
      paint(it);
      if (panel?.item === it) showJob(it);
      if (r.job && !ACTIVE.includes(r.job.status)) return;
    }
  }

  // ================= التشغيل =================
  let scanTimer = 0, raf = 0;
  const queueScan = () => { if (!scanTimer && enabled) scanTimer = setTimeout(() => { scanTimer = 0; if (!document.hidden) scan(); }, 500); };
  const queueLayout = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; layout(false); }); };
  const observer = new MutationObserver(queueScan);
  const away = (e) => { if (panel && e.target !== root) closePanel(); };
  let lastUrl = location.href;
  const tick = setInterval(() => {
    if (!chrome.runtime?.id) return stop();
    if (location.href !== lastUrl) {
      lastUrl = location.href; closePanel();
      for (const it of items.values()) if (it.type === "media") { it.job = null; paint(it); }
      if (pagePill) { pagePill.btn.remove(); pagePill = null; }
    }
    if (document.hidden) return;
    if (enabled && !root.isConnected) document.documentElement.append(root);
    if (enabled) scan();
  }, 1500);
  // الأزرار تتبع المشغلات المتحركة بين عمليات المسح
  const follower = setInterval(() => { if (items.size && !document.hidden) queueLayout(); }, 250);

  function stop() {
    dead = true; clearInterval(tick); clearInterval(follower); observer.disconnect(); root.remove();
    removeEventListener("scroll", queueLayout, true); removeEventListener("resize", queueLayout); document.removeEventListener("pointerdown", away, true);
    window.__crystalDl = false;
  }

  function apply(s) {
    settings = { ...DEFAULTS, ...s };
    let topHost = location.hostname;
    try { topHost = isTop ? topHost : new URL(location.ancestorOrigins[location.ancestorOrigins.length - 1]).hostname; } catch { /* يبقى اسم الإطار */ }
    enabled = settings.pageButtons && !settings.hiddenSites.includes(topHost);
    if (enabled) { document.documentElement.append(root); observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "href"] }); scan(); }
    else { observer.disconnect(); closePanel(); for (const it of items.values()) it.job = null; scan(); pagePill?.btn.remove(); pagePill = null; root.remove(); }
  }

  addEventListener("scroll", queueLayout, { capture: true, passive: true });
  addEventListener("resize", queueLayout, { passive: true });
  document.addEventListener("pointerdown", away, true);
  document.addEventListener("fullscreenchange", () => layout(true));
  chrome.storage.sync.get(DEFAULTS).then(apply);
  chrome.storage.onChanged.addListener((c, area) => { if (!dead && area === "sync" && (c.pageButtons || c.hiddenSites)) chrome.storage.sync.get(DEFAULTS).then(apply); });
})();
