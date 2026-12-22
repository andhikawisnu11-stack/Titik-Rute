import { ensureProfile, getSafeSession, type SessionUser } from "@/lib/auth/server";
import { getSql, isDatabaseConfigured } from "@/lib/db";
import type { MemberRole } from "@/lib/types/trip";

export class AuthGuardError extends Error {
  constructor(
    message: string,
    public readonly status: 401 | 403 | 404 | 503
  ) {
    super(message);
    this.name = "AuthGuardError";
  }
}

function getAdminEmailAllowlist(): Set<string> {
  const raw = process.env.ADMIN_EMAILS ?? "";
  return new Set(
    raw
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  );
}

export async function requireSession(): Promise<{
  user: SessionUser;
  isAdmin: boolean;
}> {
  const { user } = await getSafeSession();
  if (!user) {
    throw new AuthGuardError("Silakan masuk terlebih dahulu.", 401);
  }
  const { isAdmin: dbIsAdmin } = await ensureProfile(user);
  const emailMatch =
    Boolean(user.email) &&
    getAdminEmailAllowlist().has(user.email.trim().toLowerCase());
  return { user, isAdmin: dbIsAdmin || emailMatch };
}

export async function requireAdmin(): Promise<{ user: SessionUser }> {
  const { user, isAdmin } = await requireSession();
  if (!isAdmin) {
    throw new AuthGuardError("Halaman ini hanya tersedia untuk admin.", 403);
  }
  return { user };
}

export interface TripAccessResult {
  user: SessionUser;
  memberId: string;
  role: MemberRole;
  maxMembers: number;
  tier: "trial" | "trip_pass" | "jelajah_pass";
}

export async function requireTripAccess(
  tripId: string,
  allowedRoles: MemberRole[] = ["owner", "editor", "viewer"]
): Promise<TripAccessResult> {
  const { user } = await requireSession();
  if (!isDatabaseConfigured()) {
    throw new AuthGuardError("Basis data belum dikonfigurasi.", 503);
  }

  const sql = getSql();
  const rows = (await sql.query(
    `SELECT tm.id AS member_id, tm.role, t.max_members, t.tier
       FROM trips t
       JOIN trip_members tm ON tm.trip_id = t.id
      WHERE t.id = $1 AND tm.user_id = $2
      LIMIT 1`,
    [tripId, user.id]
  )) as {
    member_id: string;
    role: MemberRole;
    max_members: number;
    tier: "trial" | "trip_pass" | "jelajah_pass";
  }[];

  const row = rows[0];
  if (!row) {
    throw new AuthGuardError("Perjalanan tidak ditemukan atau tidak memiliki akses.", 404);
  }

  if (!allowedRoles.includes(row.role)) {
    throw new AuthGuardError("Peranmu tidak diizinkan mengubah bagian ini.", 403);
  }

  return {
    user,
    memberId: row.member_id,
    role: row.role,
    maxMembers: row.max_members,
    tier: row.tier,
  };
}
