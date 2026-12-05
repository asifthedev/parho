import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createHash } from "node:crypto";

// PDF storage on any S3-compatible service: Cloudflare R2 (the hosted app), MinIO (Docker), AWS S3 and others.
// The browser uploads and downloads PDFs straight from storage with short-lived signed URLs,
// so big files never pass through the app server.
//
// Configuration (see docs/configuration.md):
//   S3_ENDPOINT, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_BUCKET, S3_REGION (default "auto")
//   S3_PUBLIC_ENDPOINT: the address the browser uses, when it differs from the server's (e.g. Docker)
//   S3_FORCE_PATH_STYLE=true: for MinIO and most self-hosted stores
// Cloudflare R2 can also be set with R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET.

type StorageConfig = {
  endpoint: string;
  publicEndpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  region: string;
  forcePathStyle: boolean;
};

function config(): StorageConfig {
  const env = process.env;
  const endpoint = env.S3_ENDPOINT || (env.R2_ACCOUNT_ID ? `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : "");
  const accessKeyId = env.S3_ACCESS_KEY_ID || env.R2_ACCESS_KEY_ID || "";
  const secretAccessKey = env.S3_SECRET_ACCESS_KEY || env.R2_SECRET_ACCESS_KEY || "";
  const bucket = env.S3_BUCKET || env.R2_BUCKET || "";
  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) {
    throw new Error("PDF storage is not set up. Set S3_ENDPOINT, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY and S3_BUCKET (or the R2_* variables).");
  }
  return {
    endpoint,
    publicEndpoint: env.S3_PUBLIC_ENDPOINT || endpoint,
    accessKeyId,
    secretAccessKey,
    bucket,
    region: env.S3_REGION || "auto",
    forcePathStyle: env.S3_FORCE_PATH_STYLE === "true",
  };
}

const clients = new Map<string, S3Client>();

// `forBrowser`: signs URLs with the public address, since the signature covers the host.
function client(forBrowser = false): S3Client {
  const c = config();
  const endpoint = forBrowser ? c.publicEndpoint : c.endpoint;
  let s3 = clients.get(endpoint);
  if (!s3) {
    s3 = new S3Client({
      region: c.region,
      endpoint,
      forcePathStyle: c.forcePathStyle,
      credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
      // Only send checksum headers we ask for; R2 rejects the SDK's automatic CRC headers on signed uploads.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
    clients.set(endpoint, s3);
  }
  return s3;
}

const bucket = () => config().bucket;

export const MAX_PDF_BYTES = 200 * 1024 * 1024;

export function bookKey(userId: string, hash: string) {
  return `users/${userId}/books/${hash}.pdf`;
}

// The signature covers the exact size and type, so storage rejects a bigger or different upload on this URL.
// (R2 does not check a checksum on presigned PUTs, so the content itself is checked by verifyUpload.)
export function uploadUrl(key: string, size: number) {
  return getSignedUrl(
    client(true),
    new PutObjectCommand({ Bucket: bucket(), Key: key, ContentType: "application/pdf", ContentLength: size }),
    { expiresIn: 15 * 60, signableHeaders: new Set(["content-type", "content-length"]) },
  );
}

// Reads the stored file back and checks it is a PDF with the SHA-256 the browser claimed.
// A file that fails is deleted. Returns false if the file is missing or wrong.
export async function verifyUpload(key: string, hashHex: string): Promise<boolean> {
  const s3 = client();
  let ok = false;
  try {
    const obj = await s3.send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
    const hash = createHash("sha256");
    let head = "";
    for await (const chunk of obj.Body as AsyncIterable<Uint8Array>) {
      if (head.length < 5) head += Buffer.from(chunk.subarray(0, 5)).toString("latin1");
      hash.update(chunk);
    }
    ok = head.startsWith("%PDF-") && hash.digest("hex") === hashHex;
  } catch {
    return false;
  }
  if (!ok) await s3.send(new DeleteObjectCommand({ Bucket: bucket(), Key: key })).catch(() => {});
  return ok;
}

export async function deleteObject(key: string) {
  await client().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
}

export function downloadUrl(key: string) {
  return getSignedUrl(client(true), new GetObjectCommand({ Bucket: bucket(), Key: key, ResponseContentType: "application/pdf" }), {
    expiresIn: 15 * 60,
  });
}
