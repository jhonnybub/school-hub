/* On-device storage for תיק עבודות. Nothing here is sent to a server. */
(function () {
  "use strict";

  const DB_NAME = "tik-avodot";
  const DB_VERSION = 1;
  const SEED_ID = "seed-schoolhub";

  function req(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function txDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("aborted"));
    });
  }

  let dbPromise = null;

  function openDB() {
    if (!("indexedDB" in window)) {
      return Promise.reject(new Error("no-idb"));
    }
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const open = indexedDB.open(DB_NAME, DB_VERSION);
        open.onupgradeneeded = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains("items")) {
            db.createObjectStore("items", { keyPath: "id" });
          }
          if (!db.objectStoreNames.contains("files")) {
            const files = db.createObjectStore("files", { keyPath: "id" });
            files.createIndex("byItem", "itemId", { unique: false });
          }
          if (!db.objectStoreNames.contains("meta")) {
            db.createObjectStore("meta", { keyPath: "key" });
          }
        };
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => {
          dbPromise = null;
          reject(open.error);
        };
      });
    }
    return dbPromise;
  }

  async function getMeta(key) {
    const db = await openDB();
    return req(db.transaction("meta", "readonly").objectStore("meta").get(key));
  }

  async function setMeta(key, value) {
    const db = await openDB();
    const tx = db.transaction("meta", "readwrite");
    tx.objectStore("meta").put({ key, value });
    await txDone(tx);
  }

  async function getProfile() {
    const row = await getMeta("profile");
    const name = row && typeof row.value === "string" ? row.value.trim() : "";
    return { name: name || "יהונתן" };
  }

  async function setProfileName(name) {
    await setMeta("profile", String(name || "").trim().slice(0, 40));
  }

  async function listItems() {
    const db = await openDB();
    const items = await req(db.transaction("items", "readonly").objectStore("items").getAll());
    return Array.isArray(items) ? items : [];
  }

  async function getItem(id) {
    const db = await openDB();
    return req(db.transaction("items", "readonly").objectStore("items").get(id));
  }

  async function getFile(id) {
    if (!id) return null;
    const db = await openDB();
    return req(db.transaction("files", "readonly").objectStore("files").get(id));
  }

  async function filesByItem(itemId) {
    const db = await openDB();
    const tx = db.transaction("files", "readonly");
    const all = await req(tx.objectStore("files").index("byItem").getAll(itemId));
    return Array.isArray(all) ? all : [];
  }

  async function deleteFilesForItem(itemId) {
    const existing = await filesByItem(itemId);
    if (!existing.length) return;
    const db = await openDB();
    const tx = db.transaction("files", "readwrite");
    existing.forEach((file) => tx.objectStore("files").delete(file.id));
    await txDone(tx);
  }

  async function clearItemsAndFiles() {
    const db = await openDB();
    const tx = db.transaction(["items", "files"], "readwrite");
    tx.objectStore("items").clear();
    tx.objectStore("files").clear();
    await txDone(tx);
  }

  async function saveItem(fields, opts) {
    const options = opts || {};
    const db = await openDB();
    const id = fields.id || crypto.randomUUID();
    const prev = fields.id ? await getItem(fields.id) : null;
    const now = Date.now();
    const tx = db.transaction(["items", "files"], "readwrite");
    const items = tx.objectStore("items");
    const files = tx.objectStore("files");
    let coverId = prev && prev.coverId ? prev.coverId : null;

    if (options.removeCover && coverId) {
      files.delete(coverId);
      coverId = null;
    }

    if (options.coverFile) {
      if (coverId) files.delete(coverId);
      coverId = crypto.randomUUID();
      const cover = options.coverFile;
      files.put({
        id: coverId,
        itemId: id,
        role: "cover",
        name: options.coverName || cover.name || "cover",
        type: options.coverType || cover.type || "image/jpeg",
        size: cover.size || 0,
        createdAt: now,
        blob: cover,
      });
    }

    (options.removeFileIds || []).forEach((fileId) => {
      if (fileId && fileId !== coverId) files.delete(fileId);
    });

    (options.newFiles || []).forEach((file) => {
      files.put({
        id: crypto.randomUUID(),
        itemId: id,
        role: "attachment",
        name: file.name || "file",
        type: file.type || "application/octet-stream",
        size: file.size || 0,
        createdAt: now,
        blob: file,
      });
    });

    const record = {
      id,
      title: fields.title,
      category: fields.category,
      subject: fields.subject || "",
      date: fields.date,
      description: fields.description || "",
      link: fields.link || "",
      coverId,
      createdAt: fields.createdAt || (prev && prev.createdAt) || now,
      updatedAt: fields.updatedAt || now,
    };
    items.put(record);
    await txDone(tx);
    return record;
  }

  async function deleteItem(id) {
    await deleteFilesForItem(id);
    const db = await openDB();
    const tx = db.transaction("items", "readwrite");
    tx.objectStore("items").delete(id);
    await txDone(tx);
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result || "");
        const comma = text.indexOf(",");
        resolve(comma >= 0 ? text.slice(comma + 1) : text);
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  function base64ToBlob(data, type) {
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: type || "application/octet-stream" });
  }

  async function fileRecordToJson(file) {
    return {
      name: file.name,
      type: file.type,
      data: await blobToBase64(file.blob),
    };
  }

  async function exportBackup() {
    const profile = await getProfile();
    const items = await listItems();
    const exported = [];
    for (const item of items) {
      const files = await filesByItem(item.id);
      const cover = files.find((file) => file.id === item.coverId) || null;
      const attachments = files.filter((file) => file.role === "attachment");
      exported.push({
        id: item.id,
        title: item.title,
        category: item.category,
        subject: item.subject || "",
        date: item.date,
        description: item.description || "",
        link: item.link || "",
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        cover: cover ? await fileRecordToJson(cover) : null,
        files: await Promise.all(attachments.map(fileRecordToJson)),
      });
    }
    return {
      app: "tik-avodot",
      version: 1,
      exportedAt: new Date().toISOString(),
      profile: { name: profile.name },
      items: exported,
    };
  }

  function cleanLink(value) {
    if (typeof value !== "string" || !value.trim()) return "";
    try {
      const url = new URL(value.trim());
      if (url.protocol === "http:" || url.protocol === "https:") return url.href;
    } catch (err) {
      return "";
    }
    return "";
  }

  function todayISO() {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return now.getFullYear() + "-" + month + "-" + day;
  }

  async function importBackup(data, mode) {
    if (!data || data.app !== "tik-avodot" || !Array.isArray(data.items)) {
      const error = new Error("bad-file");
      error.code = "bad-file";
      throw error;
    }
    if (data.version !== 1) {
      const error = new Error("bad-version");
      error.code = "bad-version";
      throw error;
    }
    if (mode === "replace") await clearItemsAndFiles();

    const categories = { school: 1, app: 1, creation: 1, other: 1 };
    let count = 0;
    for (const raw of data.items) {
      if (!raw || typeof raw.title !== "string" || !raw.title.trim()) continue;
      const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : crypto.randomUUID();
      if (mode !== "replace") await deleteFilesForItem(id);

      let coverFile = null;
      if (raw.cover && raw.cover.data) {
        coverFile = new File(
          [base64ToBlob(raw.cover.data, raw.cover.type)],
          raw.cover.name || "cover",
          { type: raw.cover.type || "image/jpeg" }
        );
      }
      const newFiles = [];
      (raw.files || []).forEach((file) => {
        if (!file || !file.data) return;
        newFiles.push(new File(
          [base64ToBlob(file.data, file.type)],
          file.name || "file",
          { type: file.type || "application/octet-stream" }
        ));
      });

      const date = typeof raw.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : todayISO();
      await saveItem({
        id,
        title: raw.title.trim().slice(0, 120),
        category: categories[raw.category] ? raw.category : "other",
        subject: String(raw.subject || "").trim().slice(0, 40),
        date,
        description: String(raw.description || "").slice(0, 2000),
        link: cleanLink(raw.link),
        createdAt: typeof raw.createdAt === "number" ? raw.createdAt : Date.now(),
        updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : Date.now(),
      }, {
        coverFile,
        removeCover: !coverFile,
        newFiles,
      });
      count += 1;
    }

    if (data.profile && typeof data.profile.name === "string" && data.profile.name.trim()) {
      await setProfileName(data.profile.name);
    }
    await setMeta("seeded", true);
    return count;
  }

  async function usedBytes() {
    const items = await listItems();
    let total = 0;
    for (const item of items) {
      const files = await filesByItem(item.id);
      files.forEach((file) => {
        total += file.size || (file.blob && file.blob.size) || 0;
      });
    }
    return total;
  }

  async function seedIfNeeded() {
    const seeded = await getMeta("seeded");
    if (seeded && seeded.value) return;
    const items = await listItems();
    if (items.length) {
      await setMeta("seeded", true);
      return;
    }

    let coverFile = null;
    try {
      const response = await fetch("assets/schoolhub-cover.jpg");
      if (response.ok) {
        const blob = await response.blob();
        coverFile = new File([blob], "schoolhub-cover.jpg", { type: blob.type || "image/jpeg" });
      }
    } catch (err) {
      coverFile = null;
    }

    await saveItem({
      id: SEED_ID,
      title: "SchoolHub",
      category: "app",
      subject: "",
      date: "2026-12-01",
      description: "אפליקציה שבניתי לכיתה: מערכת שעות, מבחנים ועלון שבועי. נפתחת מהטלפון.",
      link: "https://jhonnybub.github.io/school-hub/",
      createdAt: Date.parse("2026-12-01T09:00:00"),
      updatedAt: Date.parse("2026-12-01T09:00:00"),
    }, { coverFile });
    await setMeta("seeded", true);
  }

  window.TikDB = {
    getProfile,
    setProfileName,
    listItems,
    getItem,
    getFile,
    filesByItem,
    saveItem,
    deleteItem,
    exportBackup,
    importBackup,
    usedBytes,
    seedIfNeeded,
    cleanLink,
  };
})();
