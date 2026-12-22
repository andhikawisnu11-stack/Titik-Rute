import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

let cachedS3: S3Client | null = null;

export function isReceiptStorageConfigured(): boolean {
  return Boolean(
    process.env.S3_ENDPOINT?.trim() &&
      process.env.S3_BUCKET?.trim() &&
      process.env.S3_ACCESS_KEY_ID?.trim() &&
      process.env.S3_SECRET_ACCESS_KEY?.trim()
  );
}

function getS3Client(): S3Client {
  if (!isReceiptStorageConfigured()) {
    throw new Error("Penyimpanan foto struk privat belum dikonfigurasi.");
  }
  if (!cachedS3) {
    cachedS3 = new S3Client({
      region: process.env.S3_REGION?.trim() || "ap-southeast-1",
      endpoint: process.env.S3_ENDPOINT!.trim(),
      forcePathStyle: true,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID!.trim(),
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!.trim(),
      },
    });
  }
  return cachedS3;
}

export function getReceiptBucket(): string {
  return process.env.S3_BUCKET?.trim() || "";
}

export async function createReceiptUploadUrl(params: {
  objectKey: string;
  contentType: string;
  contentLength: number;
  expiresInSeconds?: number;
}): Promise<string> {
  const client = getS3Client();
  const cmd = new PutObjectCommand({
    Bucket: getReceiptBucket(),
    Key: params.objectKey,
    ContentType: params.contentType,
    ContentLength: params.contentLength,
  });
  return getSignedUrl(client, cmd, {
    expiresIn: params.expiresInSeconds ?? 300,
  });
}

export async function createReceiptReadUrl(
  objectKey: string,
  expiresInSeconds = 300
): Promise<string> {
  const client = getS3Client();
  const cmd = new GetObjectCommand({
    Bucket: getReceiptBucket(),
    Key: objectKey,
  });
  return getSignedUrl(client, cmd, { expiresIn: expiresInSeconds });
}
