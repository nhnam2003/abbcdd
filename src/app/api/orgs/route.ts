// API tổ chức — chỉ superadmin (M0-03).
// GET: list orgs · POST {name}: tạo org · PATCH {orgId, active}: bật/tắt org.

import { NextRequest, NextResponse } from "next/server";
import { initAdmin, getAdminDb, isAdminConfigured } from "@/lib/firebase-admin";
import { getCaller, deny, bad } from "../_lib/authz";

export async function GET(req: NextRequest) {
  const caller = await getCaller(req);
  if (!caller || caller.role !== "superadmin") return deny();
  if (!isAdminConfigured()) return deny("Chưa cấu hình Admin SDK.");
  initAdmin();
  const snap = await getAdminDb()!.collection("organizations").orderBy("createdAt", "desc").get();
  const db = getAdminDb()!;
  const orgs = await Promise.all(
    snap.docs.map(async (d) => {
      const countSnap = await db.collection("users").where("orgId", "==", d.id).count().get();
      return { id: d.id, ...(d.data() as Record<string, unknown>), members: countSnap.data().count };
    })
  );
  const totalUsers = orgs.reduce((s, o) => s + (o.members as number), 0);
  return NextResponse.json({ orgs, totalUsers });
}

export async function POST(req: NextRequest) {
  const caller = await getCaller(req);
  if (!caller || caller.role !== "superadmin") return deny();
  const body = (await req.json().catch(() => null)) as { name?: string } | null;
  const name = (body?.name ?? "").trim();
  if (!name) return bad("Vui lòng nhập tên tổ chức.");
  if (!isAdminConfigured()) return deny("Chưa cấu hình Admin SDK.");
  initAdmin();
  const ref = await getAdminDb()!.collection("organizations").add({
    name,
    active: true,
    setupCompleted: false,
    plan: "basic",
    ownerUid: null,
    createdAt: new Date().toISOString(),
  });
  return NextResponse.json({ orgId: ref.id });
}

export async function PATCH(req: NextRequest) {
  const caller = await getCaller(req);
  if (!caller || caller.role !== "superadmin") return deny();
  const body = (await req.json().catch(() => null)) as { orgId?: string; active?: boolean } | null;
  if (!body?.orgId || typeof body.active !== "boolean") return bad("Thiếu orgId/active.");
  if (!isAdminConfigured()) return deny("Chưa cấu hình Admin SDK.");
  initAdmin();
  await getAdminDb()!.collection("organizations").doc(body.orgId).update({ active: body.active });
  return NextResponse.json({ ok: true });
}
