import { z } from "zod";

// Shared helpers for API routes: input validation and safe error responses.

// An error whose message is safe to show to the user.
export class AppError extends Error {
  constructor(
    message: string,
    public status = 400,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

// Anything else becomes a generic 500, so stack traces and database details never reach the browser.
export function errorResponse(err: unknown) {
  if (err instanceof AppError) return Response.json({ error: err.message, ...err.extra }, { status: err.status });
  console.error(err);
  return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

// Reads and validates a JSON body. Throws an AppError with a readable message.
export async function readBody<T extends z.ZodType>(req: Request, schema: T, maxBytes = 1_000_000): Promise<z.infer<T>> {
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > maxBytes) throw new AppError("This request is too large.", 413);
  const raw = await req.text();
  if (raw.length > maxBytes) throw new AppError("This request is too large.", 413);
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new AppError("Invalid request.");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    // Our own messages are written for people ("Agent ID should look like…"); zod's generic ones get the field name.
    const custom = /^[A-Z]/.test(issue.message) && !/^Invalid input|^Too (big|small)|^Expected/.test(issue.message);
    throw new AppError(custom ? issue.message : `Invalid request: ${issue.path.join(".") || "body"} ${issue.message.toLowerCase()}`);
  }
  return parsed.data;
}

// Blocks state-changing requests that come from another website (CSRF), on top of SameSite cookies.
export function checkOrigin(req: Request) {
  if (req.method === "GET" || req.method === "HEAD") return;
  if (req.headers.get("sec-fetch-site") === "cross-site") throw new AppError("Cross-site request blocked.", 403);
  const origin = req.headers.get("origin");
  if (!origin) return;
  const allowed = new Set([new URL(req.url).origin]);
  if (process.env.BETTER_AUTH_URL) allowed.add(new URL(process.env.BETTER_AUTH_URL).origin);
  if (!allowed.has(origin)) throw new AppError("Cross-site request blocked.", 403);
}

// ---------- Schemas ----------

export const sha256 = z.string().regex(/^[0-9a-f]{64}$/, "must be a SHA-256 hash");
export const pageNumber = z.number().int().min(1).max(100_000);
// A JPEG data URL of a boxed area of a page. ~1.5 MB is far more than a real selection needs.
export const imageDataUrl = z.string().max(1_500_000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/, "must be a JPEG");

const block = z.discriminatedUnion("type", [
  z.object({ type: z.literal("heading"), text: z.string().max(2_000) }),
  z.object({ type: z.literal("paragraph"), text: z.string().max(20_000) }),
  z.object({ type: z.literal("quote"), text: z.string().max(5_000) }),
  z.object({ type: z.literal("list"), items: z.array(z.string().max(5_000)).max(200) }),
]);
export const pageTranslation = z.object({
  blocks: z.array(block).max(300),
  glossary: z.array(z.object({ word: z.string().max(200), meaning: z.string().max(1_000) })).max(50),
});
