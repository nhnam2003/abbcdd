// Helpers xác thực cho API routes (server-only).
// Caller gửi Firebase ID token ở header Authorization: Bearer <token>.

import { NextRequest, NextResponse } from "next/server";
import { initAdmin, getAdminDb, isAdminConfigured } from "@/lib/firebase-admin";

export interface CallerProfile {
  uid: string;
  role: string;
  orgId?: string;
}

export async function getCaller(req: NextRequest): Promise<CallerProfile | null> {
  try {
    if (!isAdminConfigured()) return null;
    initAdmin();
    const { getAdminAuthInstance } = await import("@/lib/firebase-admin");
    const adminAuth = getAdminAuthInstance();
    if (!adminAuth) return null;
    const header = req.headers.get("authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) return null;
    const decoded = await adminAuth.verifyIdToken(token);
    const db = getAdminDb();
    if (!db) return null;
    const snap = await db.collection("users").doc(decoded.uid).get();
    if (!snap.exists) return null;
    const data = snap.data() as Record<string, unknown>;
    if (data.orgId === undefined && data.role !== "superadmin") {
      // User chưa gán org (trước backfill) — từ chối API quản trị.
      return null;
    }
    return { uid: decoded.uid, role: data.role as string, orgId: data.orgId as string | undefined };
  } catch {
    return null;
  }
}

export function deny(message = "Không có quyền."): NextResponse {
  return NextResponse.json({ error: message }, { status: 403 });
}

export function bad(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 400 });
}
