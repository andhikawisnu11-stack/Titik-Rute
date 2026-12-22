import { NextResponse } from "next/server";
import { getAuthServer, isAuthConfigured } from "@/lib/auth/server";

type ParamsContext = { params: Promise<{ path: string[] }> };

function isBlockedAdminAuthPath(segments: string[]): boolean {
  const joined = segments.join("/").toLowerCase();
  return joined === "admin" || joined.startsWith("admin/");
}

function guardOrDelegate(method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH") {
  return async (request: Request, context: ParamsContext) => {
    const { path } = await context.params;
    if (isBlockedAdminAuthPath(path)) {
      return NextResponse.json(
        { error: "Endpoint tidak tersedia." },
        { status: 403 }
      );
    }

    if (!isAuthConfigured()) {
      return NextResponse.json(
        { error: "Layanan masuk akun belum dikonfigurasi pada server." },
        { status: 503 }
      );
    }

    const handlers = getAuthServer().handler();
    return handlers[method](request, context);
  };
}

export const GET = guardOrDelegate("GET");
export const POST = guardOrDelegate("POST");
export const PUT = guardOrDelegate("PUT");
export const DELETE = guardOrDelegate("DELETE");
export const PATCH = guardOrDelegate("PATCH");
