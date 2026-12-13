/* תיק עבודות — gallery, item pages, and the add/edit form. Data lives in db.js. */
(function () {
  "use strict";

  const CATS = [
    { id: "school", label: "עבודה לבית ספר", emoji: "📚" },
    { id: "app", label: "אפליקציה", emoji: "✨" },
    { id: "creation", label: "יצירה", emoji: "🎨" },
    { id: "other", label: "אחר", emoji: "📌" },
  ];

  const SUBJECTS = [
    "מתמטיקה", "עברית", "אנגלית", "היסטוריה", "אזרחות", "ספרות", "תנ״ך",
    "ביולוגיה", "פיזיקה", "כימיה", "גאוגרפיה", "ערבית", "חינוך גופני",
    "אמנות", "מחשבים", "חינוך", "מזרחנות",
  ];

  const ALLOWED_EXT = {
    pdf: 1, png: 1, jpg: 1, jpeg: 1, gif: 1, webp: 1, heic: 1,
    pptx: 1, docx: 1, mp4: 1, mov: 1, webm: 1, m4v: 1,
  };

  const MAX_FILE = 100 * 1024 * 1024;
  const state = { name: "יהונתן", items: [], query: "", filter: "all", route: { name: "home" } };
  const urls = new Set();
  let routeGen = 0;
  let toastTimer = 0;
  let formSnapshot = "";
  let formExtraDirty = false;

  function catById(id) {
    return CATS.find((cat) => cat.id === id) || CATS[CATS.length - 1];
  }

  function h(tag, attrs) {
    const el = document.createElement(tag);
    const children = Array.prototype.slice.call(arguments, 2);
    if (attrs) {
      Object.keys(attrs).forEach((key) => {
        const value = attrs[key];
        if (value == null || value === false) return;
        if (key === "class") el.className = value;
        else if (key === "hidden") el.hidden = true;
        else if (key === "value" && "value" in el) el.value = value;
        else if (key === "checked") el.checked = !!value;
        else if (key.indexOf("on") === 0 && typeof value === "function") {
          el.addEventListener(key.slice(2).toLowerCase(), value);
        } else el.setAttribute(key, value === true ? "" : String(value));
      });
    }
    children.forEach((child) => append(el, child));
    return el;
  }

  function mount(el, nodes) {
    el.replaceChildren.apply(el, nodes.filter((node) => node != null && node !== false));
  }

  function append(el, child) {
    if (child == null || child === false) return;
    if (Array.isArray(child)) {
      child.forEach((part) => append(el, part));
      return;
    }
    el.append(child.nodeType ? child : document.createTextNode(String(child)));
  }

  function svg(paths) {
    const span = document.createElement("span");
    span.className = "ico";
    span.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + "</svg>";
    return span;
  }

  const I = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    back: '<path d="m9 6 6 6-6 6"/>',
    gear: '<path fill="currentColor" stroke="none" d="M19.14 12.94c.04-.3.06-.61.06-.94s-.02-.64-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.2 7.2 0 0 0-1.63-.94l-.36-2.54a.5.5 0 0 0-.5-.42h-3.84a.5.5 0 0 0-.5.42l-.36 2.54c-.59.22-1.14.54-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.71 8.84a.5.5 0 0 0 .12.64l2.03 1.58c-.04.3-.06.62-.06.94s.02.64.06.94l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.13.22.39.31.6.22l2.39-.96c.49.4 1.04.72 1.63.94l.36 2.54c.05.24.26.42.5.42h3.84c.24 0 .45-.18.5-.42l.36-2.54c.59-.22 1.14-.54 1.63-.94l2.39.96c.22.09.47 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    trash: '<path d="M4 7h16M9 7V5h6v2M8 7l1 13h6l1-13"/>',
    pencil: '<path d="M4 20h4l10-10-4-4L4 16v4zM13 7l4 4"/>',
    download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
    link: '<path d="M10 14a5 5 0 0 0 7.1.1l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1"/><path d="M14 10a5 5 0 0 0-7.1-.1l-2 2a5 5 0 0 0 7.1 7.1l1.1-1.1"/>',
  };

  function track(blob) {
    const url = URL.createObjectURL(blob);
    urls.add(url);
    return url;
  }

  function revokeAll() {
    urls.forEach((url) => URL.revokeObjectURL(url));
    urls.clear();
  }

  function todayISO() {
    const now = new Date();
    return now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
  }

  function formatDate(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || "";
    const parts = iso.split("-").map(Number);
    return new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "short", year: "numeric" }).format(new Date(parts[0], parts[1] - 1, parts[2]));
  }

  function formatSize(bytes) {
    const size = Number(bytes) || 0;
    if (size < 1024) return size + " בתים";
    if (size < 1024 * 1024) return Math.max(1, Math.round(size / 1024)) + " ק״ב";
    const mb = size / (1024 * 1024);
    return (mb >= 10 ? mb.toFixed(0) : mb.toFixed(1)) + " מ״ב";
  }

  function countLabel(count) {
    if (count === 0) return "אין עדיין יצירות";
    if (count === 1) return "יצירה אחת";
    return count + " יצירות";
  }

  function extOf(name) {
    const parts = String(name || "").toLowerCase().split(".");
    return parts.length > 1 ? parts.pop() : "";
  }

  function allowedFile(file) {
    if (ALLOWED_EXT[extOf(file.name)]) return true;
    const type = file.type || "";
    return type.indexOf("image/") === 0 || type.indexOf("video/") === 0 || type === "application/pdf";
  }

  function isImage(file) {
    const type = file.type || "";
    if (type.indexOf("image/") === 0) return true;
    return { png: 1, jpg: 1, jpeg: 1, gif: 1, webp: 1, heic: 1 }[extOf(file.name)] === 1;
  }

  function kindOf(file) {
    const ext = extOf(file.name);
    const type = file.type || "";
    if (type === "application/pdf" || ext === "pdf") return { emoji: "📄", label: "PDF" };
    if (type.indexOf("video/") === 0 || ext === "mp4" || ext === "mov" || ext === "webm" || ext === "m4v") return { emoji: "🎬", label: "וידאו" };
    if (isImage(file)) return { emoji: "🖼️", label: "תמונה" };
    if (ext === "pptx") return { emoji: "📊", label: "מצגת" };
    if (ext === "docx") return { emoji: "📝", label: "מסמך" };
    return { emoji: "📎", label: "קובץ" };
  }

  function canPreview(file) {
    const kind = kindOf(file);
    return kind.label === "PDF" || kind.label === "וידאו" || kind.label === "תמונה";
  }

  function parseRoute() {
    const raw = (location.hash || "#/").replace(/^#/, "");
    const path = raw.charAt(0) === "/" ? raw : "/" + raw;
    const parts = path.split("/").filter(Boolean);
    if (parts[0] === "item" && parts[1]) return { name: "detail", id: decodeURIComponent(parts[1]) };
    if (parts[0] === "new") return { name: "form", id: null };
    if (parts[0] === "edit" && parts[1]) return { name: "form", id: decodeURIComponent(parts[1]) };
    return { name: "home" };
  }

  function go(hash, replace) {
    if (replace) {
      history.replaceState(null, "", hash);
      onRoute();
      return;
    }
    if ((location.hash || "#/") === hash) onRoute();
    else location.hash = hash;
  }

  function toast(message) {
    const node = document.getElementById("toast");
    node.textContent = message;
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { node.hidden = true; }, 2800);
  }

  function letterOf(name) {
    const trimmed = String(name || "").trim();
    if (!trimmed) return "יה";
    if ("יוךףץן".indexOf(trimmed.charAt(0)) !== -1 && trimmed.length > 1) return trimmed.slice(0, 2);
    return trimmed.charAt(0);
  }

  function applyTheme(choice) {
    const stored = choice || localStorage.getItem("tikAvodot.theme") || "system";
    try { localStorage.setItem("tikAvodot.theme", stored); } catch (err) { /* private mode */ }
    const dark = stored === "dark" || (stored !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.documentElement.dataset.themeChoice = stored;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#100e16" : "#f3efe7");
  }

  function updateOffline() {
    const banner = document.getElementById("offline");
    if (banner) banner.hidden = navigator.onLine;
  }

  function updateFab(route) {
    const fab = document.getElementById("fab");
    if (fab) fab.hidden = route.name !== "home";
  }

  function closeOverlay() {
    const overlay = document.getElementById("overlay");
    overlay.hidden = true;
    overlay.replaceChildren();
  }

  function openOverlay(node, onBackdrop) {
    const overlay = document.getElementById("overlay");
    const backdrop = h("div", { class: "backdrop", onClick: onBackdrop || closeOverlay });
    overlay.replaceChildren(backdrop, node);
    overlay.hidden = false;
    const focusable = node.querySelector("input, button, a");
    if (focusable) focusable.focus();
  }

  function renderShell() {
    const app = document.getElementById("app");
    const fab = h("button", {
      class: "fab",
      id: "fab",
      type: "button",
      "aria-label": "הוספת יצירה",
      onClick: () => go("#/new"),
    }, svg(I.plus));
    app.replaceChildren(
      h("header", { class: "top", id: "top" }),
      h("div", { class: "offline", id: "offline", hidden: navigator.onLine }, "אין חיבור לאינטרנט — התיק עדיין כאן"),
      h("main", { class: "view", id: "view" }),
      fab
    );
  }

  function renderHeader(route) {
    const top = document.getElementById("top");
    if (route.name === "home") {
      document.title = "תיק עבודות";
      top.replaceChildren(
        h("div", { class: "top-row" },
          h("h1", { class: "brand" },
            h("img", { class: "brand-mark", src: "icon-192.png", alt: "" }),
            h("span", { class: "brand-text" }, "תיק עבודות")
          ),
          h("span", { class: "grow" }),
          h("button", { class: "icon-btn", type: "button", "aria-label": "הגדרות", onClick: openSettings }, svg(I.gear))
        ),
        h("button", { class: "profile", type: "button", onClick: editName },
          h("span", { class: "avatar", "aria-hidden": "true" }, letterOf(state.name)),
          h("span", { class: "profile-text" },
            h("span", { class: "name-row" },
              h("span", { class: "profile-name" }, state.name),
              h("span", { class: "edit-pill" }, "עריכה")
            ),
            h("span", { class: "profile-sub" }, "כל מה שיצרתי, במקום אחד")
          )
        )
      );
      return;
    }

    const title = route.name === "detail" ? "היצירה" : (route.id ? "עריכת יצירה" : "יצירה חדשה");
    document.title = "תיק עבודות · " + title;
    top.replaceChildren(
      h("div", { class: "top-row" },
        h("button", { class: "icon-btn", type: "button", "aria-label": "חזרה", onClick: back }, svg(I.back)),
        h("h1", { class: "screen-title grow" }, title),
        h("span", { class: "icon-btn", style: "visibility:hidden", "aria-hidden": "true" })
      )
    );
  }

  function back() {
    if (state.route.name === "form" && (snapshotNow() !== formSnapshot || formExtraDirty)) {
      confirmDialog({
        title: "לצאת בלי לשמור?",
        text: "מה שכתבת עכשיו לא יישמר.",
        confirmLabel: "יציאה",
        danger: true,
      }).then((ok) => { if (ok) leave(); });
      return;
    }
    leave();
  }

  function leave() {
    if (history.length > 1) history.back();
    else go("#/");
  }

  function compareItems(a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  }

  function visibleItems() {
    const query = state.query.trim().toLowerCase();
    return state.items.filter((item) => {
      if (state.filter !== "all" && item.category !== state.filter) return false;
      if (!query) return true;
      const cat = catById(item.category);
      const hay = [item.title, item.description, item.subject, item.link, cat.label].join("\n").toLowerCase();
      return hay.indexOf(query) !== -1;
    });
  }

  function placeholder(cat) {
    return h("div", { class: "ph " + cat.id }, h("span", { "aria-hidden": "true" }, cat.emoji));
  }

  function card(item) {
    const cat = catById(item.category);
    const bits = [];
    if (item.category === "school" && item.subject) bits.push(item.subject);
    bits.push(formatDate(item.date));
    const cover = h("div", { class: "cover" },
      item.coverUrl
        ? h("img", { src: item.coverUrl, alt: "" })
        : placeholder(cat),
      h("span", { class: "badge" }, cat.emoji + " " + cat.label)
    );
    const image = cover.querySelector("img");
    if (image) image.addEventListener("error", () => { image.replaceWith(placeholder(cat)); });
    return h("button", {
      class: "card",
      type: "button",
      onClick: () => go("#/item/" + encodeURIComponent(item.id)),
    },
      cover,
      h("div", { class: "card-body" },
        h("span", { class: "card-title" }, item.title),
        h("p", { class: "card-meta" }, bits.join(" · "))
      )
    );
  }

  function emptyArt() {
    const wrap = document.createElement("div");
    wrap.className = "empty-art";
    wrap.setAttribute("aria-hidden", "true");
    wrap.innerHTML = [
      '<svg viewBox="0 0 160 120" width="148" height="120" fill="none">',
      '<rect x="28" y="36" width="86" height="64" rx="16" fill="#8d7bff" transform="rotate(-8 71 68)"/>',
      '<rect x="42" y="30" width="86" height="64" rx="16" fill="#ffb020" transform="rotate(6 85 62)"/>',
      '<rect x="36" y="40" width="90" height="66" rx="18" fill="#fffaf5"/>',
      '<rect x="50" y="56" width="48" height="8" rx="4" fill="#ff6a3d"/>',
      '<rect x="50" y="72" width="34" height="8" rx="4" fill="#d9d3c8"/>',
      '<circle cx="118" cy="28" r="8" fill="#ff6a3d"/>',
      '<path d="M122 18l2 6 6 2-6 2-2 6-2-6-6-2 6-2 2-6z" fill="#8d7bff"/>',
      "</svg>",
    ].join("");
    return wrap;
  }

  async function renderHome(view, gen) {
    const items = await TikDB.listItems();
    const covers = new Map();
    await Promise.all(items.map(async (item) => {
      if (!item.coverId) return;
      const file = await TikDB.getFile(item.coverId);
      if (file && file.blob) covers.set(item.id, file.blob);
    }));
    if (gen !== routeGen) return;
    items.forEach((item) => {
      const blob = covers.get(item.id);
      if (blob) item.coverUrl = track(blob);
    });
    items.sort(compareItems);
    state.items = items;

    const search = h("div", { class: "search" },
      svg(I.search),
      h("input", {
        type: "text",
        inputmode: "search",
        id: "q",
        placeholder: "חיפוש לפי שם, מקצוע או תיאור",
        "aria-label": "חיפוש",
        value: state.query,
        autocomplete: "off",
      }),
      h("button", { class: "clear-btn", type: "button", id: "clear-q", hidden: !state.query }, "ניקוי")
    );
    const chips = h("div", { class: "chips", role: "group", "aria-label": "סינון לפי סוג" },
      chipButton("all", "הכל"),
      CATS.map((cat) => chipButton(cat.id, cat.label))
    );
    const grid = h("div", { class: "grid", id: "grid" });
    const empty = h("div", { class: "empty", id: "empty" });
    view.className = "view";
    view.replaceChildren(search, chips, h("p", { class: "countline", id: "countline" }), grid, empty);
    search.querySelector("input").addEventListener("input", (event) => {
      state.query = event.target.value;
      search.querySelector("#clear-q").hidden = !state.query;
      paintGrid();
    });
    search.querySelector("#clear-q").addEventListener("click", () => {
      state.query = "";
      const input = search.querySelector("input");
      input.value = "";
      search.querySelector("#clear-q").hidden = true;
      input.focus();
      paintGrid();
    });
    paintGrid();
  }

  function chipButton(id, label) {
    return h("button", {
      class: "chip",
      type: "button",
      "aria-pressed": state.filter === id ? "true" : "false",
      onClick: () => {
        state.filter = id;
        document.querySelectorAll(".chip").forEach((chip) => {
          chip.setAttribute("aria-pressed", chip.textContent === label ? "true" : "false");
        });
        paintGrid();
      },
    }, label);
  }

  function paintGrid() {
    const grid = document.getElementById("grid");
    const empty = document.getElementById("empty");
    const count = document.getElementById("countline");
    if (!grid || !empty) return;
    const items = visibleItems();
    if (count) {
      const filtering = state.filter !== "all" || state.query.trim();
      count.textContent = filtering
        ? items.length + " מתוך " + state.items.length
        : countLabel(state.items.length);
    }
    grid.replaceChildren.apply(grid, items.map(card));
    grid.hidden = items.length === 0;
    empty.hidden = items.length !== 0;
    empty.replaceChildren();
    if (!items.length && state.items.length === 0) {
      const art = emptyArt();
      empty.append(
        art,
        h("h2", null, "התיק עוד ריק"),
        h("p", null, "כל עבודה, אפליקציה, ציור או סרטון שתוסיף נשמרים כאן בטלפון."),
        h("button", { class: "btn btn-primary", type: "button", onClick: () => go("#/new") }, "הוספת יצירה")
      );
    } else if (!items.length) {
      empty.append(
        h("h2", null, "לא נמצא כלום"),
        h("p", null, "אפשר לנקות את החיפוש או לבחור «הכל»."),
        h("button", { class: "btn", type: "button", onClick: () => {
          state.query = "";
          state.filter = "all";
          const input = document.getElementById("q");
          if (input) input.value = "";
          document.querySelectorAll(".chip").forEach((chip, index) => {
            chip.setAttribute("aria-pressed", index === 0 ? "true" : "false");
          });
          const clear = document.getElementById("clear-q");
          if (clear) clear.hidden = true;
          paintGrid();
        } }, "הצגת הכול")
      );
    }
  }

  async function renderDetail(view, id, gen) {
    const item = await TikDB.getItem(id);
    if (gen !== routeGen) return;
    view.className = "view narrow";
    if (!item) {
      view.replaceChildren(
        h("div", { class: "missing" },
          h("h2", null, "היצירה לא נמצאה"),
          h("p", null, "אולי היא נמחקה מהטלפון."),
          h("button", { class: "btn", type: "button", onClick: () => go("#/") }, "חזרה לתיק")
        )
      );
      return;
    }
    const files = await TikDB.filesByItem(id);
    if (gen !== routeGen) return;
    files.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    const cat = catById(item.category);
    const cover = files.find((file) => file.id === item.coverId);
    const attachments = files.filter((file) => file.role === "attachment");
    const hero = h("div", { class: "hero" }, cover && cover.blob
      ? h("img", { src: track(cover.blob), alt: "" })
      : placeholder(cat));
    const heroImg = hero.querySelector("img");
    if (heroImg) heroImg.addEventListener("error", () => heroImg.replaceWith(placeholder(cat)));

    const kickerBits = [cat.emoji + " " + cat.label];
    if (item.category === "school" && item.subject) kickerBits.push(item.subject);

    let link = null;
    const safeLink = TikDB.cleanLink(item.link);
    if (safeLink) {
      let host = safeLink;
      try { host = new URL(safeLink).host.replace(/^www\./, ""); } catch (err) { host = safeLink; }
      link = h("a", { class: "link-btn", href: safeLink, target: "_blank", rel: "noopener noreferrer" },
        svg(I.link),
        h("span", { class: "link-copy" },
          h("strong", null, "פתיחת הקישור"),
          h("span", { class: "link-host" }, host)
        )
      );
    }

    mount(view, [
      hero,
      h("div", { class: "kicker" }, kickerBits.join(" · ")),
      h("h2", { class: "detail-title" }, item.title),
      h("p", { class: "detail-date" }, formatDate(item.date)),
      h("div", { class: "action-row" },
        h("button", { class: "btn btn-ghost", type: "button", onClick: () => go("#/edit/" + encodeURIComponent(item.id)) }, "עריכה"),
        h("button", { class: "btn btn-ghost", type: "button", onClick: () => removeItem(item) }, "מחיקה")
      ),
      item.description ? h("p", { class: "prose" }, item.description) : null,
      link,
      h("h3", { class: "section-label" }, "קבצים מצורפים"),
      attachments.length
        ? h("div", { class: "file-list" }, attachments.map((file) => fileRow(file, false)))
        : h("p", { class: "help" }, "אין קבצים מצורפים"),
    ]);
  }

  function fileRow(file, removable) {
    const kind = kindOf(file);
    const actions = [];
    if (!removable && canPreview(file)) {
      actions.push(h("button", { class: "text-btn", type: "button", onClick: () => openViewer(file) }, "פתיחה"));
    }
    if (!removable) {
      actions.push(h("button", { class: "text-btn", type: "button", onClick: () => downloadFile(file) }, "הורדה"));
    }
    if (removable) {
      actions.push(h("button", {
        class: "text-btn danger",
        type: "button",
        onClick: () => removable(),
      }, "הסרה"));
    }
    const note = !removable && !canPreview(file) ? "נפתח באפליקציה מתאימה" : kind.label;
    return h("div", { class: "file-row" },
      h("div", { class: "file-ico", "aria-hidden": "true" }, kind.emoji),
      h("div", { class: "file-main" },
        h("div", { class: "file-name" }, file.name || "קובץ"),
        h("div", { class: "file-size" }, note + " · " + formatSize(file.size || (file.blob && file.blob.size)))
      ),
      h("div", { class: "file-actions" }, actions)
    );
  }

  function openViewer(file) {
    const url = URL.createObjectURL(file.blob);
    const kind = kindOf(file);
    let body;
    if (kind.label === "תמונה") body = h("img", { src: url, alt: file.name || "" });
    else if (kind.label === "וידאו") body = h("video", { src: url, controls: true, playsinline: true });
    else body = h("iframe", { src: url, title: file.name || "PDF" });
    const viewer = h("div", { class: "viewer", role: "dialog", "aria-modal": "true", "aria-label": file.name || "קובץ" },
      h("div", { class: "viewer-bar" },
        h("button", { class: "icon-btn", type: "button", "aria-label": "סגירה", onClick: close }, svg(I.close)),
        h("div", { class: "viewer-name" }, file.name || "קובץ"),
        h("button", { class: "text-btn", type: "button", onClick: () => downloadFile(file) }, "הורדה")
      ),
      h("div", { class: "viewer-body" }, body)
    );
    function close() {
      URL.revokeObjectURL(url);
      closeOverlay();
    }
    openOverlay(viewer, close);
  }

  function downloadFile(file) {
    const url = URL.createObjectURL(file.blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name || "file";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function removeItem(item) {
    confirmDialog({
      title: "למחוק את «" + item.title + "»?",
      text: "היצירה תימחק מהטלפון. גיבוי שכבר ייצאת נשאר אצלך.",
      confirmLabel: "מחיקה",
      danger: true,
    }).then(async (ok) => {
      if (!ok) return;
      try {
        await TikDB.deleteItem(item.id);
        toast("נמחק");
        go("#/", true);
      } catch (err) {
        console.error(err);
        toast("לא הצלחתי למחוק");
      }
    });
  }

  function confirmDialog(options) {
    return new Promise((resolve) => {
      let settled = false;
      function finish(value) {
        if (settled) return;
        settled = true;
        closeOverlay();
        resolve(value);
      }
      const modal = h("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-label": options.title },
        h("h2", null, options.title),
        h("p", null, options.text),
        h("div", { class: "modal-actions" },
          h("button", {
            class: options.danger ? "btn btn-danger" : "btn btn-primary",
            type: "button",
            onClick: () => finish(true),
          }, options.confirmLabel),
          h("button", { class: "btn btn-ghost", type: "button", onClick: () => finish(false) }, "ביטול")
        )
      );
      openOverlay(modal, () => finish(false));
    });
  }

  async function renderForm(view, id, gen) {
    let item = null;
    let files = [];
    if (id) {
      item = await TikDB.getItem(id);
      if (gen !== routeGen) return;
      if (!item) {
        view.className = "view narrow";
        view.replaceChildren(h("div", { class: "missing" },
          h("h2", null, "היצירה לא נמצאה"),
          h("button", { class: "btn", type: "button", onClick: () => go("#/") }, "חזרה לתיק")
        ));
        return;
      }
      files = await TikDB.filesByItem(id);
      if (gen !== routeGen) return;
    }
    const cover = item ? files.find((file) => file.id === item.coverId) : null;
    const attachments = files.filter((file) => file.role === "attachment");
    formExtraDirty = false;
    const draft = {
      category: item ? item.category : "creation",
      coverFile: null,
      removeCover: false,
      existingCover: cover || null,
      existingFiles: attachments.slice(),
      removed: {},
      newFiles: [],
    };

    const subjectValue = item && item.subject ? item.subject : "";
    const subjectKnown = SUBJECTS.indexOf(subjectValue) !== -1;

    view.className = "view narrow";
    const error = h("div", { class: "form-error", id: "form-error", hidden: true });
    const subjectField = subjectBlock(subjectValue, subjectKnown);
    const coverBox = h("div", { class: "cover-pick", id: "cover-box" });
    const fileList = h("div", { class: "file-list", id: "file-list" });

    const form = h("form", { id: "item-form", novalidate: true },
      error,
      field("שם", h("input", {
        type: "text",
        id: "title",
        required: true,
        maxlength: "120",
        placeholder: "לדוגמה: מצגת בהיסטוריה",
        value: item ? item.title : "",
        autocomplete: "off",
      })),
      h("div", { class: "field" },
        h("span", null, "סוג"),
        h("div", { class: "cats", id: "cats" }, CATS.map((cat) => h("button", {
          class: "cat",
          type: "button",
          "data-cat": cat.id,
          "aria-pressed": draft.category === cat.id ? "true" : "false",
          onClick: () => selectCategory(cat.id),
        }, h("em", null, cat.emoji), cat.label)))
      ),
      subjectField,
      field("תאריך", h("input", { type: "date", id: "date", required: true, value: item ? item.date : todayISO() })),
      field("תיאור קצר", h("textarea", {
        id: "description",
        maxlength: "2000",
        placeholder: "במשפט או שניים — מה זה?",
      })),
      h("div", { class: "field" },
        h("span", null, "תמונת שער"),
        coverBox
      ),
      h("label", { class: "field" },
        h("span", null, "קישור (לא חובה)"),
        h("input", {
          type: "url",
          id: "link",
          inputmode: "url",
          dir: "ltr",
          placeholder: "https://",
          value: item && item.link ? item.link : "",
          autocomplete: "off",
        }),
        h("p", { class: "help" }, "אם היצירה חיה באינטרנט")
      ),
      h("div", { class: "field" },
        h("span", null, "קבצים (לא חובה)"),
        h("p", { class: "help" }, "PDF, תמונה, מצגת, מסמך וורד או וידאו. עד 100 מ״ב לקובץ."),
        fileList,
        h("div", { class: "pick-row", style: "margin-top:8px" },
          h("label", { class: "pick-label" },
            "הוספת קבצים",
            h("input", { class: "file-input", type: "file", id: "files", multiple: true, accept: acceptList() })
          )
        )
      )
    );

    const description = form.querySelector("#description");
    description.value = item && item.description ? item.description : "";

    const bar = h("div", { class: "savebar" },
      h("div", { class: "savebar-inner" },
        h("button", { class: "btn btn-ghost", type: "button", onClick: back }, "ביטול"),
        h("button", { class: "btn btn-primary", type: "submit", form: "item-form", id: "save-btn" }, "שמירה")
      )
    );

    view.replaceChildren(form, bar);
    selectCategory(draft.category);
    paintCover();
    paintFiles();
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submitForm(item, draft);
    });
    form.querySelector("#files").addEventListener("change", (event) => {
      addFiles(event.target.files, draft);
      event.target.value = "";
    });
    formSnapshot = snapshotNow();

    function selectCategory(id) {
      draft.category = id;
      form.querySelectorAll(".cat").forEach((button) => {
        button.setAttribute("aria-pressed", button.getAttribute("data-cat") === id ? "true" : "false");
      });
      subjectField.hidden = id !== "school";
    }

    function paintCover() {
      coverBox.replaceChildren();
      const source = draft.coverFile || (!draft.removeCover && draft.existingCover && draft.existingCover.blob);
      if (source) {
        const img = h("img", { class: "cover-preview", alt: "תצוגה של תמונת השער" });
        img.src = source === draft.coverFile ? track(draft.coverFile) : track(draft.existingCover.blob);
        img.addEventListener("error", () => { img.hidden = true; });
        coverBox.append(img);
      }
      const row = h("div", { class: "pick-row" });
      const label = h("label", { class: "pick-label" },
        source ? "החלפת תמונה" : "בחירת תמונה",
        h("input", { class: "file-input", type: "file", accept: "image/*" })
      );
      label.querySelector("input").addEventListener("change", (event) => {
        const file = event.target.files && event.target.files[0];
        event.target.value = "";
        if (!file) return;
        if (!isImage(file)) {
          showFormError("תמונת השער צריכה להיות תמונה.");
          return;
        }
        if (file.size > MAX_FILE) {
          showFormError("התמונה גדולה מדי (מעל 100 מ״ב).");
          return;
        }
        draft.coverFile = file;
        draft.removeCover = false;
        formExtraDirty = true;
        paintCover();
      });
      row.append(label);
      if (source) {
        row.append(h("button", { class: "text-btn danger", type: "button", onClick: () => {
          draft.coverFile = null;
          draft.removeCover = true;
          formExtraDirty = true;
          paintCover();
        } }, "הסרת תמונה"));
      }
      coverBox.append(row);
    }

    function paintFiles() {
      fileList.replaceChildren();
      const rows = [];
      draft.existingFiles.forEach((file) => {
        if (draft.removed[file.id]) return;
        rows.push(fileRow(file, () => {
          draft.removed[file.id] = true;
          formExtraDirty = true;
          paintFiles();
        }));
      });
      draft.newFiles.forEach((file, index) => {
        rows.push(fileRow(file, () => {
          draft.newFiles.splice(index, 1);
          formExtraDirty = true;
          paintFiles();
        }));
      });
      if (!rows.length) fileList.append(h("p", { class: "help" }, "עדיין אין קבצים"));
      else rows.forEach((row) => fileList.append(row));
    }

    function addFiles(list, target) {
      const skipped = [];
      Array.from(list || []).forEach((file) => {
        if (!allowedFile(file)) {
          skipped.push(file.name);
          return;
        }
        if (file.size > MAX_FILE) {
          skipped.push(file.name);
          return;
        }
        target.newFiles.push(file);
      });
      if (target.newFiles.length) formExtraDirty = true;
      paintFiles();
      if (skipped.length) showFormError("דילגתי על קבצים שלא נתמכים או שגדולים מ-100 מ״ב.");
    }
  }

  function subjectBlock(subjectValue, subjectKnown) {
    const select = h("select", { id: "subject" },
      h("option", { value: "" }, "בחירת מקצוע"),
      SUBJECTS.map((subject) => h("option", { value: subject }, subject)),
      h("option", { value: "__other" }, "מקצוע אחר…")
    );
    const other = h("input", {
      type: "text",
      id: "subject-other",
      maxlength: "40",
      placeholder: "שם המקצוע",
      value: subjectValue && !subjectKnown ? subjectValue : "",
      hidden: !subjectValue || subjectKnown,
    });
    if (subjectKnown) select.value = subjectValue;
    else if (subjectValue) select.value = "__other";
    select.addEventListener("change", () => {
      other.hidden = select.value !== "__other";
      if (!other.hidden) other.focus();
    });
    return h("div", { class: "field", id: "subject-field" },
      h("span", null, "מקצוע"),
      select,
      other
    );
  }

  function field(label, control) {
    return h("label", { class: "field" }, h("span", null, label), control);
  }

  function acceptList() {
    return ".pdf,.png,.jpg,.jpeg,.gif,.webp,.heic,.pptx,.docx,.mp4,.mov,.webm,.m4v,image/*,video/*,application/pdf";
  }

  function showFormError(message) {
    const node = document.getElementById("form-error");
    if (!node) {
      toast(message);
      return;
    }
    node.hidden = false;
    node.textContent = message;
  }

  function snapshotNow() {
    const title = document.getElementById("title");
    if (!title) return "";
    const description = document.getElementById("description");
    const date = document.getElementById("date");
    const link = document.getElementById("link");
    const subject = document.getElementById("subject");
    const other = document.getElementById("subject-other");
    const pressed = document.querySelector('.cat[aria-pressed="true"]');
    return JSON.stringify({
      title: title.value,
      description: description ? description.value : "",
      date: date ? date.value : "",
      link: link ? link.value : "",
      subject: subject ? subject.value : "",
      other: other ? other.value : "",
      cat: pressed ? pressed.getAttribute("data-cat") : "",
    });
  }

  function readSubject() {
    const select = document.getElementById("subject");
    if (!select || select.closest("#subject-field").hidden) return "";
    if (select.value === "__other") return document.getElementById("subject-other").value.trim();
    return select.value.trim();
  }

  async function submitForm(existing, draft) {
    const title = document.getElementById("title").value.trim();
    const date = document.getElementById("date").value;
    const description = document.getElementById("description").value.trim();
    const linkRaw = document.getElementById("link").value.trim();
    const button = document.getElementById("save-btn");
    if (!title) {
      showFormError("צריך שם ליצירה.");
      document.getElementById("title").focus();
      return;
    }
    if (!date) {
      showFormError("צריך תאריך.");
      return;
    }
    if (draft.category === "school" && !readSubject()) {
      showFormError("בעבודה לבית ספר צריך לבחור מקצוע.");
      return;
    }
    let link = "";
    if (linkRaw) {
      link = TikDB.cleanLink(linkRaw);
      if (!link) {
        showFormError("הקישור צריך להיות כתובת שמתחילה ב-https://");
        return;
      }
    }
    button.disabled = true;
    button.textContent = "שומר…";
    try {
      const saved = await TikDB.saveItem({
        id: existing ? existing.id : undefined,
        title,
        category: draft.category,
        subject: draft.category === "school" ? readSubject() : "",
        date,
        description,
        link,
        createdAt: existing ? existing.createdAt : undefined,
      }, {
        coverFile: draft.coverFile,
        removeCover: draft.removeCover,
        newFiles: draft.newFiles,
        removeFileIds: Object.keys(draft.removed),
      });
      formSnapshot = snapshotNow();
      formExtraDirty = false;
      toast("נשמר בטלפון");
      go("#/item/" + encodeURIComponent(saved.id), true);
    } catch (err) {
      console.error(err);
      button.disabled = false;
      button.textContent = "שמירה";
      const quota = err && (err.name === "QuotaExceededError" || /quota/i.test(String(err.message || "")));
      showFormError(quota ? "נגמר המקום בטלפון. כדאי למחוק משהו או לצרף קובץ קטן יותר." : "לא הצלחתי לשמור. נסו שוב.");
    }
  }

  function editName() {
    const input = h("input", { type: "text", id: "name-input", maxlength: "40", value: state.name, autocomplete: "name" });
    const modal = h("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-label": "עריכת השם" },
      h("h2", null, "איך קוראים לך?"),
      h("p", null, "השם מופיע בראש התיק, רק במכשיר הזה."),
      h("label", { class: "field" }, h("span", null, "השם בתיק"), input),
      h("div", { class: "modal-actions" },
        h("button", { class: "btn btn-primary", type: "button", onClick: save }, "שמירה"),
        h("button", { class: "btn btn-ghost", type: "button", onClick: closeOverlay }, "ביטול")
      )
    );
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") save();
    });
    openOverlay(modal);
    input.focus();
    input.select();

    async function save() {
      const name = input.value.trim();
      if (!name) {
        input.focus();
        return;
      }
      try {
        await TikDB.setProfileName(name);
        state.name = name;
        renderHeader(state.route);
        closeOverlay();
        toast("השם עודכן");
      } catch (err) {
        console.error(err);
        toast("לא הצלחתי לשמור את השם");
      }
    }
  }

  async function openSettings() {
    let usage = "";
    try { usage = "בשימוש בתיק: " + formatSize(await TikDB.usedBytes()); } catch (err) { usage = ""; }
    const choice = document.documentElement.dataset.themeChoice || "system";
    const sheet = h("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": "הגדרות" },
      h("div", { class: "sheet-handle", "aria-hidden": "true" }),
      h("h2", null, "הגדרות"),
      h("div", { class: "block" },
        h("div", { class: "field-label" }, "תצוגה"),
        h("div", { class: "seg", role: "group", "aria-label": "תצוגה" },
          themeButton("dark", "כהה", choice),
          themeButton("light", "בהיר", choice),
          themeButton("system", "לפי המכשיר", choice)
        )
      ),
      h("div", { class: "block" },
        h("div", { class: "field-label" }, "גיבוי"),
        h("p", null, "הכל נשמר רק בטלפון הזה. לפני החלפת מכשיר כדאי לייצא גיבוי, ואז לייבא אותו בטלפון החדש."),
        usage ? h("p", { class: "help", style: "margin-top:8px" }, usage) : null,
        h("div", { class: "stack-actions" },
          h("button", { class: "btn btn-primary", type: "button", id: "export-btn", onClick: exportBackup }, "ייצוא קובץ גיבוי"),
          h("label", { class: "btn", style: "text-align:center" },
            "ייבוא גיבוי",
            h("input", { class: "file-input", type: "file", accept: "application/json,.json", onChange: importBackup })
          )
        )
      ),
      h("div", { class: "block" },
        h("div", { class: "field-label" }, "מסך הבית"),
        h("p", null, "בספארי: כפתור השיתוף, ואז «הוספה למסך הבית». האפליקציה נפתחת במסך מלא, גם בלי אינטרנט.")
      )
    );
    openOverlay(sheet);
  }

  function themeButton(value, label, current) {
    return h("button", {
      type: "button",
      "aria-pressed": current === value ? "true" : "false",
      onClick: (event) => {
        applyTheme(value);
        event.currentTarget.parentElement.querySelectorAll("button").forEach((button) => {
          button.setAttribute("aria-pressed", button === event.currentTarget ? "true" : "false");
        });
      },
    }, label);
  }

  async function exportBackup() {
    const button = document.getElementById("export-btn");
    if (button) {
      button.disabled = true;
      button.textContent = "מכין גיבוי…";
    }
    try {
      const data = await TikDB.exportBackup();
      const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
      const file = {
        blob,
        name: "tik-avodot-" + todayISO() + ".json",
      };
      downloadFile(file);
      toast("הגיבוי ירד. כדאי לשמור אותו.");
      closeOverlay();
    } catch (err) {
      console.error(err);
      toast("לא הצלחתי לייצא");
      if (button) {
        button.disabled = false;
        button.textContent = "ייצוא קובץ גיבוי";
      }
    }
  }

  function importBackup(event) {
    const input = event.target;
    const file = input.files && input.files[0];
    input.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let data;
      try { data = JSON.parse(String(reader.result || "")); }
      catch (err) {
        toast("הקובץ הזה לא גיבוי של תיק העבודות");
        return;
      }
      if (!data || data.app !== "tik-avodot" || !Array.isArray(data.items)) {
        toast("הקובץ הזה לא גיבוי של תיק העבודות");
        return;
      }
      if (data.version !== 1) {
        toast("הגיבוי הזה מגרסה חדשה יותר");
        return;
      }
      askImport(data);
    };
    reader.onerror = () => toast("לא הצלחתי לקרוא את הקובץ");
    reader.readAsText(file);
  }

  function askImport(data) {
    const modal = h("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-label": "ייבוא גיבוי" },
      h("h2", null, "לייבא את הגיבוי?"),
      h("p", null, "מיזוג מוסיף ומעדכן יצירות. החלפה מלאה מוחקת את מה שיש עכשיו בטלפון ושמה במקומו את הגיבוי."),
      h("div", { class: "stack-actions" },
        h("button", { class: "btn btn-primary", type: "button", onClick: (event) => { event.currentTarget.disabled = true; runImport(data, "merge"); } }, "מיזוג"),
        h("button", { class: "btn btn-danger", type: "button", onClick: (event) => { event.currentTarget.disabled = true; runImport(data, "replace"); } }, "החלפה מלאה"),
        h("button", { class: "btn btn-ghost", type: "button", onClick: closeOverlay }, "ביטול")
      )
    );
    openOverlay(modal);
  }

  async function runImport(data, mode) {
    closeOverlay();
    toast(mode === "replace" ? "מחליף את התיק…" : "מייבא…");
    try {
      const count = await TikDB.importBackup(data, mode);
      const profile = await TikDB.getProfile();
      state.name = profile.name;
      toast(count === 1 ? "יובאה יצירה אחת" : "יובאו " + count + " יצירות");
      if (state.route.name === "home") onRoute();
      else go("#/", true);
    } catch (err) {
      console.error(err);
      if (err && err.code === "bad-version") toast("הגיבוי הזה מגרסה חדשה יותר");
      else if (err && err.name === "QuotaExceededError") toast("נגמר המקום בטלפון");
      else toast("לא הצלחתי לייבא את הגיבוי");
    }
  }

  function registerSW() {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/school-hub/portfolio/sw.js", { scope: "/school-hub/portfolio/" }).catch((err) => {
      console.error(err);
    });
  }

  function showFatal() {
    const view = document.getElementById("view");
    if (!view) return;
    view.className = "view";
    view.replaceChildren(
      h("div", { class: "missing" },
        h("h2", null, "אי אפשר לשמור במכשיר"),
        h("p", null, "צריך חלון רגיל בספארי, לא גלישה פרטית.")
      )
    );
  }

  async function onRoute() {
    const gen = ++routeGen;
    closeOverlay();
    revokeAll();
    const route = parseRoute();
    state.route = route;
    renderHeader(route);
    updateFab(route);
    const view = document.getElementById("view");
    try {
      if (route.name === "home") await renderHome(view, gen);
      else if (route.name === "detail") await renderDetail(view, route.id, gen);
      else await renderForm(view, route.id, gen);
    } catch (err) {
      if (gen !== routeGen) return;
      console.error(err);
      showFatal();
    }
  }

  async function boot() {
    renderShell();
    document.getElementById("view").append(h("p", { class: "booting" }, "רק רגע…"));
    try {
      await TikDB.seedIfNeeded();
      const profile = await TikDB.getProfile();
      state.name = profile.name;
      await onRoute();
    } catch (err) {
      console.error(err);
      showFatal();
    }
    registerSW();
    window.addEventListener("hashchange", () => { onRoute(); });
    window.addEventListener("online", updateOffline);
    window.addEventListener("offline", updateOffline);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeOverlay();
    });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
      if ((localStorage.getItem("tikAvodot.theme") || "system") === "system") applyTheme("system");
    });
  }

  boot();
})();
