export const ALLOWED_RECEIPT_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

export interface CompressedReceipt {
  blob: Blob;
  contentType: "image/webp" | "image/jpeg";
  width: number;
  height: number;
}

// Downscale receipt photos to max 1280px wide at quality 0.7 in browser
// to stay well within private object storage and egress limits.
export async function compressReceiptImage(
  file: File,
  maxWidth = 1280,
  quality = 0.7
): Promise<CompressedReceipt> {
  if (!ALLOWED_RECEIPT_MIMES.includes(file.type as (typeof ALLOWED_RECEIPT_MIMES)[number])) {
    throw new Error("Format file harus JPG, PNG, atau WebP.");
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("File bukan gambar yang valid."));
    el.src = dataUrl;
  });

  const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
  const targetWidth = Math.max(1, Math.round(img.naturalWidth * scale));
  const targetHeight = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Browser tidak mendukung kompresi gambar.");
  }
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const webpBlob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/webp", quality)
  );

  let blob = webpBlob;
  let contentType: "image/webp" | "image/jpeg" = "image/webp";

  if (!blob || blob.type !== "image/webp") {
    blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality)
    );
    contentType = "image/jpeg";
  }

  if (!blob) {
    throw new Error("Gagal mengompresi foto struk.");
  }
  if (blob.size > MAX_RECEIPT_BYTES) {
    throw new Error("Ukuran foto masih melebihi 5 MB setelah kompresi.");
  }

  return { blob, contentType, width: targetWidth, height: targetHeight };
}
