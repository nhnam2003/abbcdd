// API chốt lead → học viên (F2-04) — owner/admin trong org.
// POST /api/leads/convert {leadId, parentName, name?, phoneNumber?, guitarLevel?, joinDate?, classId?}
// Tạo hồ sơ HV (validate + chặn trùng SĐT), optionally xếp lớp thử (check sĩ số),
// lead sang "won" + gắn studentId. Lead đã won/lost bị chặn (không tạo 2 HV).

import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, initAdmin, isAdminConfigured } from "@/lib/firebase-admin";
import { getCaller, deny, bad } from "../../_lib/authz";
import { levelFromCourse } from "@/modules/leads/domain";
import { validateStudentInput, DEFAULT_MAX_STUDENTS } from "@/modules/enrollment/domain";
import { StudentPhone } from "@/shared/kernel/value-object";

export async function POST(req: NextRequest) {
  const caller = await getCaller(req);
  if (!caller) return deny();
  if (!["owner", "admin"].includes(caller.role)) return deny("Chỉ quản lý chốt lead.");
  if (!isAdminConfigured()) return deny("Chưa cấu hình Admin SDK.");
  initAdmin();
  const db = getAdminDb()!;
  const orgId = caller.orgId!;

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const leadId = body?.leadId as string | undefined;
  if (!leadId) return bad("Thiếu lead.");

  const leadSnap = await db.collection("leads").doc(leadId).get();
  if (!leadSnap.exists) return bad("Lead không tồn tại.");
  const lead = leadSnap.data() as {
    orgId: string; name: string; phone: string; course: string;
    status: string; studentId?: string;
  };
  if (lead.orgId !== orgId) return deny();
  if (lead.status === "won" || lead.studentId) return bad("Lead này đã chuyển thành học viên rồi.");

  const name = ((body?.name as string) || lead.name).trim();
  const phoneRaw = ((body?.phoneNumber as string) || lead.phone).trim();
  const guitarLevel = (body?.guitarLevel as string) || levelFromCourse(lead.course);
  const joinDate = (body?.joinDate as string) || new Date().toISOString().slice(0, 10);
  const parentName = ((body?.parentName as string) ?? "").trim();
  if (!parentName) return bad("Nhập tên phụ huynh (hoặc người liên hệ) để tạo hồ sơ.");

  const phone = StudentPhone.create(phoneRaw).value;
  const studentInput = {
    orgId,
    name,
    parentName,
    phoneNumber: phone,
    guitarLevel: guitarLevel as "Cơ bản (Đệm hát)" | "Cổ điển (Classic)" | "Nâng cao (Fingerstyle)",
    joinDate,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  try {
    validateStudentInput({ ...studentInput, guitarLevel: studentInput.guitarLevel });
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Hồ sơ học viên không hợp lệ.");
  }

  // Chống trùng SĐT với HV đã có trong org.
  const dup = await db
    .collection("students")
    .where("orgId", "==", orgId)
    .where("phoneNumber", "==", phone)
    .limit(1)
    .get();
  if (!dup.empty) {
    return bad(`SĐT ${phone} đã có trong danh sách học viên "${dup.docs[0].data().name}".`);
  }

  // Xếp lớp thử (optional): cùng org + còn chỗ.
  const classId = (body?.classId as string | undefined) || "";
  let classRef: FirebaseFirestore.DocumentReference<FirebaseFirestore.DocumentData> | null = null;
  if (classId) {
    classRef = db.collection("classes").doc(classId);
    const clsSnap = await classRef.get();
    if (!clsSnap.exists) return bad("Lớp không tồn tại.");
    const cls = clsSnap.data() as { orgId: string; studentIds?: string[]; maxStudents?: number; active: boolean };
    if (cls.orgId !== orgId) return deny();
    if (!cls.active) return bad("Lớp đã ngừng hoạt động.");
    const ids = cls.studentIds ?? [];
    const max = cls.maxStudents ?? DEFAULT_MAX_STUDENTS;
    if (ids.length >= max) return bad(`Lớp đã đầy (${ids.length}/${max}). Chọn lớp khác.`);
  }

  const studentRef = await db.collection("students").add(studentInput);
  if (classRef && classId) {
    const clsSnap = await classRef.get();
    const ids = ((clsSnap.data()?.studentIds as string[]) ?? []).filter(Boolean);
    if (!ids.includes(studentRef.id)) await classRef.update({ studentIds: [...ids, studentRef.id] });
  }

  await db.collection("leads").doc(leadId).update({
    status: "won",
    studentId: studentRef.id,
    name,
    phone,
    consultantUid: caller.uid,
    updatedAt: new Date().toISOString(),
  });

  return NextResponse.json({ studentId: studentRef.id, classId: classId || null });
}
