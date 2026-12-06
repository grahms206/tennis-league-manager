import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { loadPhoto } from "@/lib/storage";

export async function GET(_req: Request, { params }: { params: Promise<{ matchId: string }> }) {
  const u = await getCurrentUser();
  if (!u || (!u.isSuperAdmin && !u.roles.length)) return new NextResponse("Sign in first", { status: 401 });
  const { matchId } = await params;
  const [m] = await db.select({ photoPath: s.teamMatches.photoPath }).from(s.teamMatches).where(eq(s.teamMatches.id, matchId));
  if (!m?.photoPath) return new NextResponse("No photo", { status: 404 });
  const photo = await loadPhoto(m.photoPath);
  if (!photo) return new NextResponse("No photo", { status: 404 });
  return new NextResponse(new Uint8Array(photo.bytes), {
    headers: { "content-type": photo.contentType, "cache-control": "private, max-age=3600" },
  });
}
