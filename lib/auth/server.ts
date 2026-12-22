import { createNeonAuth, type NeonAuth } from "@neondatabase/auth/next/server";
import { getSql, isDatabaseConfigured } from "@/lib/db";

let cachedAuth: NeonAuth | null = null;

export function isAuthConfigured(): boolean {
  const baseUrl = process.env.NEON_AUTH_BASE_URL?.trim();
  const secret = process.env.NEON_AUTH_COOKIE_SECRET?.trim();
  return Boolean(baseUrl && secret && secret.length >= 32);
}

export function getAuthServer(): NeonAuth {
  if (!isAuthConfigured()) {
    throw new Error(
      "Konfigurasi autentikasi server belum lengkap (NEON_AUTH_BASE_URL / NEON_AUTH_COOKIE_SECRET)."
    );
  }
  if (!cachedAuth) {
    cachedAuth = createNeonAuth({
      baseUrl: process.env.NEON_AUTH_BASE_URL!.trim(),
      cookies: {
        secret: process.env.NEON_AUTH_COOKIE_SECRET!.trim(),
        sessionDataTtl: 300,
      },
    });
  }
  return cachedAuth;
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  image?: string | null;
}

export async function getSafeSession(): Promise<{
  user: SessionUser | null;
  sessionId: string | null;
}> {
  if (!isAuthConfigured()) {
    return { user: null, sessionId: null };
  }
  try {
    const auth = getAuthServer();
    const res = await auth.getSession();
    const user = res?.data?.user;
    if (!user?.id) {
      return { user: null, sessionId: null };
    }
    return {
      user: {
        id: user.id,
        email: user.email ?? "",
        name: user.name ?? user.email?.split("@")[0] ?? "Traveler",
        image: user.image ?? null,
      },
      sessionId: res?.data?.session?.id ?? null,
    };
  } catch {
    return { user: null, sessionId: null };
  }
}

export async function ensureProfile(user: SessionUser): Promise<{
  isAdmin: boolean;
}> {
  if (!isDatabaseConfigured()) {
    return { isAdmin: false };
  }
  const sql = getSql();
  const rows = (await sql.query(
    `INSERT INTO profiles (user_id, email, display_name, avatar_url, updated_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (user_id) DO UPDATE SET
       email = EXCLUDED.email,
       display_name = COALESCE(NULLIF(EXCLUDED.display_name, ''), profiles.display_name),
       avatar_url = COALESCE(EXCLUDED.avatar_url, profiles.avatar_url),
       updated_at = NOW()
     RETURNING is_admin`,
    [user.id, user.email || null, user.name || null, user.image || null]
  )) as { is_admin: boolean }[];

  return { isAdmin: Boolean(rows[0]?.is_admin) };
}
