// Run: npm run dev, then npm run test:security.
// Probes the local app like an attacker would, with a throwaway @test.local user. Prints VULN / ok per check.
import { createHash, createHmac, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const app = process.argv[2] ?? process.cwd();
const base = "http://localhost:3000";
const require = createRequire(app + "/package.json");
const env = Object.fromEntries(
  readFileSync(app + "/.env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
process.env.DATABASE_URL = env.DATABASE_URL;
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const id = randomBytes(16).toString("hex");
await prisma.user.create({ data: { id, name: "attacker", email: "attacker@test.local", emailVerified: true } });
const token = randomBytes(24).toString("hex");
await prisma.session.create({ data: { id: randomBytes(16).toString("hex"), token, userId: id, expiresAt: new Date(Date.now() + 3600e3) } });
const cookie = `better-auth.session_token=${encodeURIComponent(`${token}.${createHmac("sha256", env.BETTER_AUTH_SECRET).update(token).digest("base64")}`)}`;

const call = async (path, init = {}) => {
  const res = await fetch(base + path, { ...init, headers: { "Content-Type": "application/json", cookie, ...(init.headers ?? {}) } });
  const text = await res.text();
  return { status: res.status, text, headers: res.headers };
};
const report = (name, vuln, detail = "") => console.log(`${vuln ? "VULN" : "ok  "}  ${name}${detail ? "  — " + detail : ""}`);

try {
  // 1. Upload more bytes than declared (storage abuse).
  const small = Buffer.from("%PDF-1.4 small");
  const hash = createHash("sha256").update(small).digest("hex");
  const add = JSON.parse((await call("/api/books", { method: "POST", body: JSON.stringify({ id: hash, title: "x", size: small.length }) })).text);
  const big = Buffer.alloc(2 * 1024 * 1024, 65);
  const put = await fetch(add.uploadUrl, { method: "PUT", headers: { "Content-Type": "application/pdf" }, body: big });
  report("upload larger than declared size", put.ok, `R2 answered ${put.status}`);

  // 1b. The honest upload still works end to end.
  const okPut = await fetch(add.uploadUrl, { method: "PUT", headers: { "Content-Type": "application/pdf" }, body: small });
  const okMark = await call(`/api/books/${hash}`, { method: "PATCH", body: JSON.stringify({ uploaded: true }) });
  report("honest upload + mark uploaded FAILS", !(okPut.ok && okMark.status === 200), `R2 ${okPut.status}, mark ${okMark.status}`);

  // 2. Upload a non-PDF with a fake content type / different hash, then try to mark it uploaded.
  const html = Buffer.from("<html><script>alert(1)</script></html>");
  const h2 = createHash("sha256").update(Buffer.from("other")).digest("hex");
  const add2 = JSON.parse((await call("/api/books", { method: "POST", body: JSON.stringify({ id: h2, title: "fake", size: html.length }) })).text);
  const put2 = await fetch(add2.uploadUrl, { method: "PUT", headers: { "Content-Type": "application/pdf" }, body: html });
  const mark2 = await call(`/api/books/${h2}`, { method: "PATCH", body: JSON.stringify({ uploaded: true }) });
  report("file with wrong SHA-256 accepted as uploaded", mark2.status === 200, `R2 ${put2.status}, mark ${mark2.status} ${mark2.text.slice(0, 70)}`);

  // 3. Mark a book uploaded without uploading anything.
  const h3 = randomBytes(32).toString("hex");
  await call("/api/books", { method: "POST", body: JSON.stringify({ id: h3, title: "ghost", size: 10 }) });
  const fake = await call(`/api/books/${h3}`, { method: "PATCH", body: JSON.stringify({ uploaded: true }) });
  report("mark book uploaded with no file in R2", fake.status === 200, `status ${fake.status}`);

  // 4. Type confusion / bad input -> 500 with internal error text.
  const bad = [
    ["/api/asks", { rows: [{ bookId: { $ne: 1 }, page: "abc", mode: "explain", selection: 1, text: 2, createdAt: "x" }] }],
    ["/api/asks", { rows: "nope" }],
    ["/api/conversations", { bookId: "a", page: 1, selection: "s", messages: "nope" }],
    ["/api/translations", { rows: [{ bookId: 5, page: "x", data: 1 }] }],
    ["/api/books", "not json"],
  ];
  for (const [path, body] of bad) {
    const r = await call(path, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
    const leaky = r.status >= 500 || /prisma|Invalid `|at \w+ \(|TypeError|is not a function/i.test(r.text);
    report(`bad input to ${path}`, leaky, `status ${r.status} ${r.text.slice(0, 90).replace(/\s+/g, " ")}`);
  }

  // 5. Oversized payloads accepted.
  const huge = "A".repeat(3_000_000);
  const r5 = await call("/api/asks", { method: "POST", body: JSON.stringify({ rows: [{ bookId: hash, page: 1, mode: "explain", selection: huge, text: "t", createdAt: Date.now() }] }) });
  report("3 MB text stored in one ask", r5.status === 200, `status ${r5.status}`);
  const r6 = await call("/api/conversations", { method: "POST", body: JSON.stringify({ bookId: hash, page: 1, selection: "s", messages: Array.from({ length: 5000 }, () => ({ role: "user", text: "spam ".repeat(100) })) }) });
  report("5,000 messages in one conversation", r6.status === 200, `status ${r6.status}`);

  // 6. Cross-site style request (text/plain, foreign Origin).
  const csrf = await fetch(base + "/api/asks", { method: "POST", headers: { "Content-Type": "text/plain", Origin: "https://evil.example", cookie }, body: JSON.stringify({ rows: [{ bookId: hash, page: 1, mode: "explain", selection: "csrf", text: "csrf", createdAt: Date.now() }] }) });
  report("POST from foreign Origin with text/plain is processed", csrf.status === 200, `status ${csrf.status}`);

  // 7. Security headers.
  const home = await fetch(base + "/");
  for (const h of ["x-frame-options", "x-content-type-options", "referrer-policy", "content-security-policy", "permissions-policy"]) {
    report(`header ${h}`, !home.headers.get(h), home.headers.get(h) ?? "missing");
  }
  report("x-powered-by header exposed", !!home.headers.get("x-powered-by"), home.headers.get("x-powered-by") ?? "");

  // 8. Path tricks on the file route.
  const trav = await call(`/api/books/${encodeURIComponent("../../etc/passwd")}/file`);
  report("path traversal on file route", trav.status === 200, `status ${trav.status}`);

  // 9. Translate with a giant page (cost on the user's key) — expect a quick 400 before Gemini.
  const t = await call("/api/translate", { method: "POST", body: JSON.stringify({ text: "word ".repeat(400_000), bookId: hash, page: 1 }) });
  report("2 MB page text sent to translate", t.status !== 400, `status ${t.status} ${t.text.slice(0, 80)}`);

  // 10. Keys: agentId with odd characters, absurd length.
  const k = await call("/api/keys", { method: "PUT", body: JSON.stringify({ gemini: "x".repeat(100_000) }) });
  report("100 KB 'Gemini key' accepted / sent upstream", k.status === 200, `status ${k.status}`);
} finally {
  const { S3Client, DeleteObjectCommand } = require("@aws-sdk/client-s3");
  const s3 = new S3Client({ region: "auto", endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`, credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY } });
  for (const b of await prisma.book.findMany({ where: { userId: id } })) await s3.send(new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: b.fileKey }));
  for (const m of ["book", "ask", "conversation", "translation", "session", "userKeys"]) await prisma[m].deleteMany({ where: { userId: id } });
  await prisma.user.delete({ where: { id } });
  console.log("cleanup done");
  await prisma.$disconnect();
}
