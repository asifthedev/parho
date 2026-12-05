import Dexie, { type EntityTable, type Table } from "dexie";
import type { AskRow, Book, TranslationRow } from "./types";

// The browser cache. The cloud (R2 + MongoDB) is the source of truth; this keeps PDFs and pages
// on the device so reopening them is instant and costs no download.
type ParhoDb = Dexie & {
  books: EntityTable<Book, "id">;
  translations: Table<TranslationRow, [string, number]>;
  asks: EntityTable<AskRow, "id">;
};

function open(name: string): ParhoDb {
  const d = new Dexie(name) as ParhoDb;
  d.version(1).stores({
    books: "id, openedAt",
    translations: "[bookId+page], bookId",
  });
  // v2: Explain / Translate history for the Explain tab.
  d.version(2).stores({
    asks: "++id, bookId, [bookId+createdAt]",
  });
  return d;
}

// One cache per account, so two people on the same browser never see each other's books.
// `db` is a live binding: modules that import it see the signed-in user's database.
export let db: ParhoDb = null as unknown as ParhoDb;

export function openUserDb(userId: string) {
  if (db?.name !== `parho-${userId}`) {
    db?.close();
    db = open(`parho-${userId}`);
  }
  return db;
}

// The cache from before accounts existed. Its data is uploaded once to the first account that signs in.
export function openLegacyDb() {
  return open("parho");
}

export async function hashFile(file: Blob): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
