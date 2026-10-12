// API tài liệu lớp học (F2-01). PH/HV xem trong portal summary.
// Manager (chủ/admin): xem + đăng tài liệu ở trang Cài đặt.

import { NextRequest, NextResponse } from "next/server";
import { initAdmin, getAdminDb, isAdminConfigured } from "@/lib/firebase-admin";
import { getCaller, deny, bad } from "../../_lib/authz";

export async function GET(req: NextRequest) {
  const caller = await getCaller(req);
  if (!caller) return deny();
  if (!["owner", "admin"].includes(caller.role)) return deny();
  if (!isAdminConfigured()) return deny("Chưa cấu hình Admin SDK.");
  initAdmin();
  const snap = await getAdminDb()!
    .collection("materials")
    .where("orgId", "==", caller.orgId)
    .get();
  return NextResponse.json({
    materials: snap.docs.map((d) => ({ id: d.id, ...d.data() })),
  });
}

export async function POST(req: NextRequest) {
  const caller = await getCaller(req);
  if (!caller) return deny();
  if (!["owner", "admin"].includes(caller.role)) return deny();
  if (!isAdminConfigured()) return deny("Chưa cấu hình Admin SDK.");
  initAdmin();
  const body = (await req.json().catch(() => null)) as { title?: string; url?: string } | null;
  if (!body?.title?.trim() || !body?.url?.trim()) return bad("Thiếu tiêu đề/link tài liệu.");
  const ref = await getAdminDb()!.collection("materials").add({
    orgId: caller.orgId,
    title: body.title.trim(),
    url: body.url.trim(),
    createdAt: new Date().toISOString(),
  });
  return NextResponse.json({ id: ref.id });
}

export async function DELETE(req: NextRequest) {
  const caller = await getCaller(req);
  if (!caller) return deny();
  if (!["owner", "admin"].includes(caller.role)) return deny();
  if (!isAdminConfigured()) return deny("Chưa cấu hình Admin SDK.");
  initAdmin();
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return bad("Thiếu id.");
  const db = getAdminDb()!;
  const snap = await db.collection("materials").doc(id).get();
  if (!snap.exists || (snap.data()?.orgId as string) !== caller.orgId) return deny();
  await snap.ref.delete();
  return NextResponse.json({ ok: true });
}
