// API thành viên — cấp tài khoản + thu hồi (M0-03).
// - superadmin: tạo mọi role (trừ superadmin) ở mọi org; xem/thu hồi mọi user.
// - owner/admin: tạo teacher/student trong org mình; thu hồi teacher/student/admin org mình.
// GET (?orgId cho superadmin): list user org · POST: tạo · PATCH {uid, disabled}: khóa/mở.

import { NextRequest, NextResponse } from "next/server";
import { initAdmin, getAdminDb, getAdminAuthInstance, isAdminConfigured } from "@/lib/firebase-admin";
import { getCaller, deny, bad } from "../_lib/authz";

const MANAGEABLE = ["owner", "admin", "teacher", "student"] as const;

function canManage(callerRole: string, targetRole: string, sameOrg: boolean): boolean {
  if (callerRole === "superadmin") return (MANAGEABLE as readonly string[]).includes(targetRole);
  if (!sameOrg) return false;
  if (callerRole === "owner") return targetRole === "admin" || targetRole === "teacher" || targetRole === "student";
  if (callerRole === "admin") return targetRole === "teacher" || targetRole === "student";
  return false;
}

export async function GET(req: NextRequest) {
  const caller = await getCaller(req);
  if (!caller) return deny();
  if (!isAdminConfigured()) return deny("Chưa cấu hình Admin SDK.");
  initAdmin();
  const db = getAdminDb()!;
  const adminAuth = getAdminAuthInstance()!;
  const orgId = caller.role === "superadmin"
    ? new URL(req.url).searchParams.get("orgId") ?? undefined
    : caller.orgId;
  if (!orgId) return bad("Thiếu orgId.");
  if (caller.role !== "superadmin" && caller.role !== "owner" && caller.role !== "admin") return deny();
  if (caller.role !== "superadmin" && orgId !== caller.orgId) return deny();
  const snap = await db.collection("users").where("orgId", "==", orgId).get();
  const authUsers = await adminAuth.listUsers(1000);
  const disabledByUid = new Map(authUsers.users.map((u) => [u.uid, u.disabled]));
  return NextResponse.json({
    members: snap.docs.map((d) => {
      const v = d.data() as Record<string, unknown>;
      return {
        uid: d.id,
        email: v.email ?? null,
        displayName: v.displayName ?? null,
        role: v.role ?? null,
        disabled: disabledByUid.get(d.id) ?? false,
        linkedStudentIds: (v.linkedStudentIds as string[]) ?? [],
      };
    }),
  });
}

export async function POST(req: NextRequest) {
  const caller = await getCaller(req);
  if (!caller) return deny();
  const body = (await req.json().catch(() => null)) as {
    email?: string; password?: string; displayName?: string; role?: string; orgId?: string;
    linkedStudentIds?: string[];
  } | null;
  const email = (body?.email ?? "").trim();
  const password = body?.password ?? "";
  const displayName = (body?.displayName ?? "").trim() || email.split("@")[0];
  const role = body?.role ?? "";
  const orgId = body?.orgId ?? caller.orgId;
  if (!email || !password || password.length < 6) return bad("Email và mật khẩu (≥6 ký tự) bắt buộc.");
  if (!(MANAGEABLE as readonly string[]).includes(role)) return bad("Role không hợp lệ.");
  if (!orgId) return bad("Thiếu orgId.");
  if (!canManage(caller.role, role, orgId === caller.orgId)) return deny("Bạn không được tạo role này.");
  if (!isAdminConfigured()) return deny("Chưa cấu hình Admin SDK.");
  initAdmin();
  const db = getAdminDb()!;
  const adminAuth = getAdminAuthInstance()!;
  const orgSnap = await db.collection("organizations").doc(orgId).get();
  if (!orgSnap.exists) return bad("Tổ chức không tồn tại.");
  try {
    await adminAuth.getUserByEmail(email);
    return NextResponse.json({ error: "Email đã tồn tại." }, { status: 409 });
  } catch (e: unknown) {
    if ((e as { code?: string }).code !== "auth/user-not-found") throw e;
  }
  const created = await adminAuth.createUser({ email, password, displayName });
  // Liên kết HV (cho role parent/student xem portal): kiểm tra id tồn tại trong org.
  const linked: string[] = [];
  for (const sid of body?.linkedStudentIds ?? []) {
    const s = await db.collection("students").doc(sid).get();
    if (s.exists && (s.data()?.orgId as string) === orgId) linked.push(sid);
  }
  await db.collection("users").doc(created.uid).set({
    email,
    displayName,
    role,
    orgId,
    ...(linked.length > 0 ? { linkedStudentIds: linked } : {}),
    createdAt: new Date().toISOString(),
  });
  if (role === "owner") {
    await db.collection("organizations").doc(orgId).update({ ownerUid: created.uid });
  }
  return NextResponse.json({ uid: created.uid });
}

export async function PATCH(req: NextRequest) {
  const caller = await getCaller(req);
  if (!caller) return deny();
  const body = (await req.json().catch(() => null)) as { uid?: string; disabled?: boolean } | null;
  if (!body?.uid || typeof body.disabled !== "boolean") return bad("Thiếu uid/disabled.");
  if (!isAdminConfigured()) return deny("Chưa cấu hình Admin SDK.");
  initAdmin();
  const db = getAdminDb()!;
  const adminAuth = getAdminAuthInstance()!;
  const target = await db.collection("users").doc(body.uid).get();
  if (!target.exists) return bad("User không tồn tại.");
  const t = target.data() as Record<string, unknown>;
  const sameOrg = caller.role === "superadmin" || t.orgId === caller.orgId;
  if (!canManage(caller.role, t.role as string, sameOrg)) return deny("Bạn không được thu hồi user này.");
  await adminAuth.updateUser(body.uid, { disabled: body.disabled });
  return NextResponse.json({ ok: true });
}
