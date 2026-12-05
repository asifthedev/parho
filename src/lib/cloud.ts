import Dexie from "dexie";
import { db, openLegacyDb } from "./db";
import type { AskRow, Book, CloudBook, TranslationRow } from "./types";

// Browser side of cloud sync: PDFs go to R2 through signed URLs, everything else to MongoDB through the API.

async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.json !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `Server error ${res.status}`);
  return json;
}

// Deletes the book everywhere: R2 file, cloud translations and history, and this device's copy.
export async function deleteBook(id: string) {
  await api(`/api/books/${id}`, { method: "DELETE" }).catch((err: Error) => {
    // Already gone on the server (another device deleted it): still clean up here.
    if (!/not found/i.test(err.message)) throw err;
  });
  await db.transaction("rw", db.books, db.translations, db.asks, async () => {
    await db.books.delete(id);
    await db.translations.where("bookId").equals(id).delete();
    await db.asks.where("bookId").equals(id).delete();
  });
}

export type Usage = {
  storage: { used: number; limit: number };
  // The plan and this month's pages and Talk seconds (limit null = no limit).
  plan: { plan: "free" | "reader" | "scholar"; pages: { used: number; limit: number | null }; voiceSeconds: { used: number; limit: number | null }; storageMb: number };
  gemini: { set: boolean; limitHitAt: number | null };
  elevenLabs: { set: boolean; limitHitAt: number | null; credits: { used: number; limit: number; resetsAt: number | null } | null };
};

export function getUsage() {
  return api<Usage>("/api/usage");
}

// Renames the user's own book in the account and on this device.
export async function renameBook(id: string, title: string) {
  const clean = title.trim().slice(0, 300);
  if (!clean) throw new Error("The title can't be empty.");
  await api(`/api/books/${id}`, { method: "PATCH", json: { title: clean } });
  await db.books.update(id, { title: clean });
}

export function patchBook(id: string, patch: { lastPage?: number; numPages?: number; opened?: boolean }) {
  return api(`/api/books/${id}`, { method: "PATCH", json: patch }).catch(() => {});
}

export const MAX_PDF_BYTES = 200 * 1024 * 1024;

// Checks a file before anything is hashed, stored or uploaded. Returns an error message, or null if it's fine.
export async function checkPdf(file: File): Promise<string | null> {
  if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") return "Only PDF files are supported.";
  if (file.size === 0) return "This file is empty.";
  if (file.size > MAX_PDF_BYTES) return "This PDF is too big (max 200 MB).";
  const head = new TextDecoder().decode(await file.slice(0, 1024).arrayBuffer());
  if (!head.includes("%PDF-")) return "This file isn't a real PDF, even though its name ends in .pdf.";
  return null;
}

// PUT with upload progress (fetch can't report it).
function putWithProgress(url: string, file: Blob, onProgress?: (fraction: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", "application/pdf");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`Upload to storage failed (${xhr.status}).`)));
    xhr.onerror = () => reject(new Error("Upload failed. Check your internet connection."));
    xhr.send(file);
  });
}

// Registers the book in MongoDB and uploads its PDF to R2 if it isn't there yet.
export async function uploadBook(book: Book & { file: Blob }, onProgress?: (fraction: number) => void) {
  const { uploadUrl } = await api<{ uploadUrl: string | null }>("/api/books", {
    method: "POST",
    json: {
      id: book.id,
      title: book.title,
      size: book.file.size,
      numPages: book.numPages,
      lastPage: Math.max(1, book.lastPage),
      addedAt: book.addedAt,
    },
  });
  if (!uploadUrl) return onProgress?.(1);
  await putWithProgress(uploadUrl, book.file, onProgress);
  await api(`/api/books/${book.id}`, { method: "PATCH", json: { uploaded: true } });
}

export async function downloadBookFile(id: string, onProgress?: (fraction: number) => void): Promise<Blob> {
  const { url } = await api<{ url: string }>(`/api/books/${id}/file`);
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Couldn't download the book (${res.status}).`);
  const total = Number(res.headers.get("content-length") ?? 0);
  if (!total || !onProgress) return res.blob();
  // Read in chunks so the reader sees how far the download is.
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress(loaded / total);
  }
  return new Blob(chunks as BlobPart[], { type: "application/pdf" });
}

// Brings the account's library into this device's cache, and uploads books that only this device has.
export async function syncLibrary() {
  const { books, publicBooks } = await api<{ books: CloudBook[]; publicBooks: CloudBook[] }>("/api/books");
  const cloud = new Map(books.map((b) => [b.id, b]));
  const shared = new Map(publicBooks.map((b) => [b.id, b]));
  for (const b of books) {
    const local = await db.books.get(b.id);
    const fields = { title: b.title, numPages: b.numPages, lastPage: b.lastPage, openedAt: b.openedAt, translated: b.translated, public: !!b.public, shared: false };
    if (!local) await db.books.add({ id: b.id, addedAt: b.addedAt, ...fields });
    else if (b.openedAt >= local.openedAt) await db.books.update(b.id, fields);
    else await db.books.update(b.id, { translated: b.translated, public: !!b.public, shared: false });
  }
  for (const b of publicBooks) {
    // Progress on someone else's book is kept on this device only.
    const local = await db.books.get(b.id);
    if (!local) await db.books.add({ id: b.id, title: b.title, numPages: b.numPages, lastPage: 1, addedAt: b.addedAt, openedAt: 0, translated: b.translated, shared: true });
    else await db.books.update(b.id, { title: b.title, translated: b.translated });
  }
  for (const local of await db.books.toArray()) {
    // An admin made this book private again.
    if (local.shared && !shared.has(local.id)) {
      await db.books.delete(local.id);
      continue;
    }
    const c = cloud.get(local.id);
    if (!local.shared && local.file && !c?.uploaded) await uploadBook(local as Book & { file: Blob }).catch(() => {});
  }
}

// Fills this device's cache with the book's translations and Explain history.
export async function pullBook(id: string) {
  const [{ rows: translations }, { rows: asks }] = await Promise.all([
    api<{ rows: TranslationRow[] }>(`/api/translations?book=${id}`),
    api<{ rows: AskRow[] }>(`/api/asks?book=${id}`),
  ]);
  await db.transaction("rw", db.translations, db.asks, async () => {
    await db.translations.bulkPut(translations);
    await db.asks.where("bookId").equals(id).delete();
    await db.asks.bulkAdd(asks);
  });
}

export async function saveAsk(row: AskRow) {
  const { rows } = await api<{ rows: AskRow[] }>("/api/asks", { method: "POST", json: { rows: [row] } });
  await db.asks.add(rows[0] ?? row);
}

// Removes one Explain / Translate / chat row, from the account and from this device.
export async function deleteAsk(row: AskRow) {
  if (row.cloudId) await api(`/api/asks?id=${row.cloudId}`, { method: "DELETE" });
  if (row.id !== undefined) await db.asks.delete(row.id);
}

export function saveConversation(call: {
  bookId: string;
  page: number;
  selection: string;
  image?: string;
  messages: { role: "user" | "agent"; text: string; interrupted?: boolean }[];
}) {
  return api("/api/conversations", { method: "POST", json: call }).catch(() => {});
}

export type PastCall = {
  id: string;
  page: number;
  selection: string;
  createdAt: number;
  messages: { role: "user" | "agent"; text: string; interrupted: boolean }[];
};

// Saved Talk calls of a book, newest first.
export async function getConversations(bookId: string): Promise<PastCall[]> {
  const { conversations } = await api<{ conversations: (Omit<PastCall, "createdAt"> & { createdAt: string })[] }>(
    `/api/conversations?book=${bookId}`,
  );
  return conversations.map((c) => ({ ...c, createdAt: new Date(c.createdAt).getTime() }));
}

// Sends rows in small requests, so none passes the 4.5 MB limit of a Vercel function.
async function inChunks<T>(rows: T[], size: number, send: (chunk: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += size) await send(rows.slice(i, i + size));
}

const LEGACY_FLAG = "parho:legacy-synced";

// One time per browser: uploads the library saved before accounts existed to the signed-in account.
export async function migrateLegacy(onProgress: (label: string) => void) {
  try {
    if (localStorage.getItem(LEGACY_FLAG)) return;
  } catch {
    return;
  }
  if (!(await Dexie.exists("parho"))) {
    localStorage.setItem(LEGACY_FLAG, "none");
    return;
  }
  const legacy = openLegacyDb();
  // Books already uploaded, so a run that stopped halfway doesn't add the Explain history twice.
  const done = new Set<string>(JSON.parse(localStorage.getItem(`${LEGACY_FLAG}:books`) ?? "[]"));
  try {
    const books = await legacy.books.toArray();
    for (const [i, book] of books.entries()) {
      if (!book.file || done.has(book.id)) continue;
      onProgress(`Uploading your saved books to your account (${i + 1} of ${books.length})…`);
      await uploadBook(book as Book & { file: Blob });
      if (!(await db.books.get(book.id))) await db.books.add(book);

      const translations = await legacy.translations.where("bookId").equals(book.id).toArray();
      await inChunks(translations, 40, (rows) => api("/api/translations", { method: "POST", json: { rows } }));
      await db.translations.bulkPut(translations);

      const asks = await legacy.asks.where("bookId").equals(book.id).toArray();
      // Small chunks: an ask can carry an image of up to ~1.5 MB.
      await inChunks(asks, 2, (rows) =>
        // The server ignores local ids and makes its own.
        api("/api/asks", { method: "POST", json: { rows } }),
      );
      done.add(book.id);
      localStorage.setItem(`${LEGACY_FLAG}:books`, JSON.stringify([...done]));
    }
    localStorage.setItem(LEGACY_FLAG, new Date().toISOString());
  } finally {
    legacy.close();
  }
}
