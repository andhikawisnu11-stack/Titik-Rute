import fs from "node:fs";
import path from "node:path";

// Check which local image paths exist at build time to avoid 404 console errors
// when optional photos have not been placed in public/ yet.
export function getAvailablePublicAssets(relativePaths: string[]): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  const publicDir = path.join(process.cwd(), "public");

  for (const rel of relativePaths) {
    const cleanRel = rel.replace(/^\/+/, "");
    const absPath = path.join(publicDir, cleanRel);
    result[rel] = fs.existsSync(absPath);
  }

  return result;
}
