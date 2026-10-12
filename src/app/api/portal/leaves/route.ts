// API đơn nghỉ cho GV/quản lý (F2-01): danh sách chờ duyệt trong org.
// Parent/PH dùng /api/portal (summary + POST). Duyệt/từ chối qua PATCH /api/portal/route.

import { NextRequest, NextResponse } from "next/server";
import { initAdmin, getAdminDb, isAdminConfigured } from "@/lib/firebase-admin";
import { getCaller, deny } from "../../_lib/authz";

export async function GET(req: NextRequest) {
  const caller = await getCaller(req);
  if (!caller) return deny();
  if (!["owner", "admin", "teacher"].includes(caller.role)) return deny();
  if (!isAdminConfigured()) return deny("Chưa cấu hình Admin SDK.");
  initAdmin();
  const db = getAdminDb()!;
  const snap = await db
    .collection("leave_requests")
    .where("orgId", "==", caller.orgId)
    .where("status", "==", "pending")
    .get();
  const studentIds = [...new Set(snap.docs.map((d) => (d.data() as { studentId: string }).studentId))];
  const names = new Map<string, string>();
  await Promise.all(
    studentIds.map(async (sid) => {
      const s = await db.collection("students").doc(sid).get();
      if (s.exists) names.set(sid, (s.data()?.name as string) ?? sid);
    })
  );
  return NextResponse.json({
    leaves: snap.docs.map((d) => {
      const v = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        ...v,
        studentName: names.get(v.studentId as string) ?? (v.studentId as string),
      };
    }),
  });
}
