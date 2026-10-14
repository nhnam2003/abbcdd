// API portal phụ huynh/HV (F2-01). Server lọc đúng con đã liên kết (linkedStudentIds).
// GET /api/portal/summary → lịch, điểm danh, nợ phí, tài liệu, đơn nghỉ của con.
// POST /api/portal/leave → PH tạo đơn nghỉ (pending).
// PATCH /api/portal/leave {id, status} → GV/chủ/admin duyệt (approved) → buổi trong khoảng tự excused.

import { NextRequest, NextResponse } from "next/server";
import { initAdmin, getAdminDb, isAdminConfigured } from "@/lib/firebase-admin";
import { getCaller, deny, bad } from "../_lib/authz";

async function portalContext(req: NextRequest) {
  const caller = await getCaller(req);
  if (!caller) return { error: deny() };
  if (!isAdminConfigured()) return { error: deny("Chưa cấu hình Admin SDK.") };
  initAdmin();
  const db = getAdminDb()!;
  if (caller.role !== "parent" && caller.role !== "student") return { error: deny() };
  const me = await db.collection("users").doc(caller.uid).get();
  // Parent/HV đều đọc theo linkedStudentIds (chủ quán gán lúc cấp tài khoản).
  const studentIds = (me.data()?.linkedStudentIds as string[]) ?? [];
  if (studentIds.length === 0) {
    return { error: bad("Tài khoản chưa liên kết học viên nào. Liên hệ quản trị quán.") };
  }
  const orgId = caller.orgId!;
  return { db, orgId, studentIds, caller };
}

export async function GET(req: NextRequest) {
  const ctx = await portalContext(req);
  if ("error" in ctx) return ctx.error;
  const { db, orgId, studentIds } = ctx;

  const [studentSnaps, invoiceSnap, materialSnap, leaveSnap, noticeSnap] = await Promise.all([
    Promise.all(studentIds.map((id) => db.collection("students").doc(id).get())),
    db.collection("invoices").where("orgId", "==", orgId).get(),
    db.collection("materials").where("orgId", "==", orgId).get(),
    db.collection("leave_requests").where("orgId", "==", orgId).get(),
    db.collection("class_notices").where("orgId", "==", orgId).get(),
  ]);

  const students = studentSnaps.filter((s) => s.exists).map((s) => ({ id: s.id, ...s.data() }));
  const studentSet = new Set(students.map((s) => (s as { id: string }).id));
  const classIds = new Set<string>();
  const classSnap = await db.collection("classes").where("orgId", "==", orgId).get();
  const myClasses = classSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((c) => {
      const ids = (c as { studentIds?: string[] }).studentIds ?? [];
      const hit = ids.some((id) => studentSet.has(id));
      if (hit) classIds.add(c.id);
      return hit;
    });
  const invoices = invoiceSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as { id: string; studentId: string; ownerChecked?: boolean })
    // Bill máy soạn chưa qua chủ duyệt thì ẩn với PH (F2-02+).
    .filter((v) => studentSet.has(v.studentId) && v.ownerChecked !== false);
  const sheets: unknown[] = [];
  for (const cid of classIds) {
    const ss = await db.collection("attendance_sheets").where("classId", "==", cid).get();
    for (const d of ss.docs) sheets.push({ id: d.id, ...d.data() });
  }
  const materials = materialSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const leaves = leaveSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as { id: string; studentId: string })
    .filter((v) => studentSet.has(v.studentId));
  // Báo nghỉ của GV ở các lớp con đang theo (F2-03) — PH thấy ngay không chờ sweep.
  const notices = noticeSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as { id: string; classId: string })
    .filter((v) => classIds.has(v.classId));
  const orgSnap = await db.collection("organizations").doc(orgId).get();
  const org = orgSnap.exists ? { id: orgSnap.id, ...orgSnap.data() } : null;
  // HV người lớn do GV cấp quyền thì dùng portal như PH.
  const meDoc = await db.collection("users").doc(ctx.caller.uid).get();
  const canSelfPay = ctx.caller.role === "parent" || (meDoc.data()?.canSelfPay as boolean) === true;

  return NextResponse.json({ org, students, classes: myClasses, invoices, sheets, materials, leaves, notices, canSelfPay });
}

export async function POST(req: NextRequest) {
  const ctx = await portalContext(req);
  if ("error" in ctx) return ctx.error;
  const { orgId, studentIds, caller } = ctx;
  // PH luôn được; HV cần cờ canSelfPay do GV cấp.
  if (caller.role !== "parent") {
    const me = await ctx.db.collection("users").doc(caller.uid).get();
    if ((me.data()?.canSelfPay as boolean) !== true) return deny("Chỉ phụ huynh gửi đơn nghỉ.");
  }
  const body = (await req.json().catch(() => null)) as {
    studentId?: string; classId?: string; dateFrom?: string; dateTo?: string; reason?: string;
  } | null;
  if (!body?.studentId || !body?.dateFrom || !body?.dateTo) return bad("Thiếu học viên / từ ngày / đến ngày.");
  if (!studentIds.includes(body.studentId)) return deny("Học viên không thuộc quản lý của bạn.");
  if (body.dateFrom > body.dateTo) return bad("Đến ngày phải sau từ ngày.");
  const ref = await ctx.db.collection("leave_requests").add({
    orgId,
    studentId: body.studentId,
    classId: body.classId ?? "",
    dateFrom: body.dateFrom,
    dateTo: body.dateTo,
    reason: body.reason ?? "",
    status: "pending",
    byUid: caller.uid,
    createdAt: new Date().toISOString(),
  });
  return NextResponse.json({ id: ref.id });
}

export async function PATCH(req: NextRequest) {
  const caller = await getCaller(req);
  if (!caller) return deny();
  if (!["owner", "admin", "teacher"].includes(caller.role)) return deny("Chỉ GV/quản lý duyệt đơn.");
  if (!isAdminConfigured()) return deny("Chưa cấu hình Admin SDK.");
  initAdmin();
  const db = getAdminDb()!;
  const body = (await req.json().catch(() => null)) as { id?: string; status?: string } | null;
  if (!body?.id || !["approved", "rejected"].includes(body.status ?? "")) return bad("Thiếu id/trạng thái.");
  const ref = db.collection("leave_requests").doc(body.id);
  const snap = await ref.get();
  if (!snap.exists) return bad("Đơn không tồn tại.");
  const v = snap.data() as {
    orgId: string; studentId: string; classId: string; dateFrom: string; dateTo: string; status: string;
  };
  if (caller.role !== "superadmin" && v.orgId !== caller.orgId) return deny();
  await ref.update({ status: body.status });
  // Duyệt → các buổi của lớp trong khoảng nghỉ tự thành excused cho HV đó.
  if (body.status === "approved" && v.classId) {
    const sheets = await db.collection("attendance_sheets").where("classId", "==", v.classId).get();
    for (const d of sheets.docs) {
      const s = d.data() as { date: string; records: { studentId: string; status: string }[] };
      if (s.date < v.dateFrom || s.date > v.dateTo) continue;
      const recs = s.records.map((r) =>
        r.studentId === v.studentId ? { ...r, status: "excused" } : r
      );
      if (JSON.stringify(recs) !== JSON.stringify(s.records)) {
        await d.ref.update({ records: recs });
      }
    }
  }
  return NextResponse.json({ ok: true });
}
