export type Block =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "quote"; text: string }
  | { type: "list"; items: string[] };

export type GlossaryItem = { word: string; meaning: string };

export type PageTranslation = {
  blocks: Block[];
  glossary: GlossaryItem[];
};

export type Book = {
  id: string; // SHA-256 of the file
  title: string;
  numPages: number;
  lastPage: number;
  addedAt: number;
  openedAt: number;
  // Missing until the PDF is downloaded from the cloud to this device.
  file?: Blob;
  // Pages translated, as the cloud counted them. The local count is only known for books opened on this device.
  translated?: number;
  // A public book from someone else's library (made public by an admin).
  shared?: boolean;
  // The user's own book that an admin made public.
  public?: boolean;
};

// A book as the server sends it. The PDF itself is in R2.
export type CloudBook = {
  id: string;
  title: string;
  numPages: number;
  lastPage: number;
  uploaded: boolean;
  addedAt: number;
  openedAt: number;
  translated?: number;
  shared?: boolean;
  public?: boolean;
};

// Bump when the translation prompt changes. Older cached pages are then translated again.
export const TRANSLATION_VERSION = 9;

export type TranslationRow = {
  bookId: string;
  page: number;
  data: PageTranslation;
  model: string;
  createdAt: number;
  v?: number;
  // The language it is written in (LangId). Missing on rows saved before languages: Roman Urdu.
  lang?: string;
  // The second-model review that checked this translation.
  review?: { model: string; issues: number };
};

export type ReadingTheme = "light" | "sepia" | "dark";

// One Explain or Translate request on a selection, kept per book for the Explain tab.
export type AskRow = {
  id?: number;
  // Its id in MongoDB.
  cloudId?: string;
  bookId: string;
  page: number;
  // "chat": a question to the AI about the page (selection = the question, text = the answer).
  mode: "explain" | "translate" | "chat";
  selection: string;
  // JPEG data URL of a selected area, for scanned pages.
  image?: string;
  text: string;
  createdAt: number;
};
