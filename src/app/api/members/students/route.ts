// API học viên của GV (F2-02+): GV xem acc HV các lớp mình dạy + cấp/thu hồi
// quyền tự quản lý phí (canSelfPay) cho HV người lớn. Manager xem hết org.
// GET /api/members/students → acc student (+lớp đang học)
// POST /api/members/students {uid, canSelfPay} → cấp/thu hồi

import { NextRequest, NextResponse } from "next/server";
import { initAdmin, getAdminDb, isAdminConfigured } from "@/lib/firebase-admin";
import { getCaller, deny, bad } from "../../_lib/authz";

interface StudentAccount {
  uid: string;
  email: string | null;
  displayName: string | null;
  linkedStudentIds: string[];
  canSelfPay: boolean;
  classNames: string[];
}

export async function GET(req: NextRequest) {
  const caller = await getCaller(req);
  if (!caller) return deny();
  if (!["owner", "admin", "teacher"].includes(caller.role)) return deny("Chỉ GV/quản lý xem.");
  if (!isAdminConfigured()) return deny("Chưa cấu hình Admin SDK.");
  initAdmin();
  const db = getAdminDb()!;
  const orgId = caller.orgId!;

  const [userSnap, classSnap] = await Promise.all([
    db.collection("users").where("orgId", "==", orgId).where("role", "==", "student").get(),
    db.collection("classes").where("orgId", "==", orgId).where("active", "==", true).get(),
  ]);
  const myClasses =
    caller.role === "teacher"
      ? classSnap.docs.filter((d) => (d.data().teacherId as string) === caller.uid)
      : classSnap.docs;
  const myStudentIds = new Set(myClasses.flatMap((d) => ((d.data().studentIds as string[]) ?? [])));
  const classOf = new Map<string, string[]>();
  for (const c of myClasses) {
    for (const sid of ((c.data().studentIds as string[]) ?? [])) {
      classOf.set(sid, [...(classOf.get(sid) ?? []), c.data().name as string]);
    }
  }
  const accounts: StudentAccount[] = userSnap.docs
    .map((d) => {
      const v = d.data();
      const linked = (v.linkedStudentIds as string[]) ?? [];
      return {
        uid: d.id,
        email: (v.email as string) ?? null,
        displayName: (v.displayName as string) ?? null,
        linkedStudentIds: linked,
        canSelfPay: (v.canSelfPay as boolean) === true,
        classNames: [...new Set(linked.flatMap((sid) => classOf.get(sid) ?? []))],
      };
    })
    // GV chỉ thấy acc có con trong lớp mình dạy.
    .filter((a) =>
      caller.role === "teacher" ? a.linkedStudentIds.some((sid) => myStudentIds.has(sid)) : true
    );
  return NextResponse.json({ accounts });
}

export async function POST(req: NextRequest) {
  const caller = await getCaller(req);
  if (!caller) return deny();
  if (!["owner", "admin", "teacher"].includes(caller.role)) return deny("Chỉ GV/quản lý cấp quyền.");
  if (!isAdminConfigured()) return deny("Chưa cấu hình Admin SDK.");
  initAdmin();
  const db = getAdminDb()!;
  const body = (await req.json().catch(() => null)) as { uid?: string; canSelfPay?: boolean } | null;
  if (!body?.uid || typeof body.canSelfPay !== "boolean") return bad("Thiếu uid/canSelfPay.");

  const target = await db.collection("users").doc(body.uid).get();
  if (!target.exists) return bad("Tài khoản không tồn tại.");
  const t = target.data() as { orgId?: string; role?: string; linkedStudentIds?: string[] };
  if (t.orgId !== caller.orgId) return deny();
  if (t.role !== "student") return bad("Chỉ cấp quyền cho tài khoản học viên.");
  if (caller.role === "teacher") {
    const linked = t.linkedStudentIds ?? [];
    if (linked.length === 0) return deny("HV chưa liên kết hồ sơ nào.");
    const classSnap = await db.collection("classes").where("orgId", "==", caller.orgId).get();
    const mine = classSnap.docs
      .filter((d) => (d.data().teacherId as string) === caller.uid)
      .flatMap((d) => ((d.data().studentIds as string[]) ?? []));
    if (!linked.some((sid) => mine.includes(sid))) {
      return deny("Bạn chỉ được cấp quyền cho HV lớp mình dạy.");
    }
  }
  await db.collection("users").doc(body.uid).update({ canSelfPay: body.canSelfPay });
  return NextResponse.json({ ok: true, canSelfPay: body.canSelfPay });
}
