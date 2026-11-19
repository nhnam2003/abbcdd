// API lead từ landing (F2-04) — PUBLIC, không cần login (Admin SDK bypass rules).
// POST /api/leads {name, phone, course, note?, orgId?}
// - Validate như form học viên (SĐT VN, khóa trong danh sách).
// - Chống spam theo SĐT: lead đang mở → chặn; ≥2 trong 24h → chặn.
// - Fan-out notification type new_lead cho owner/admin (in-app, best-effort).

import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, initAdmin, isAdminConfigured } from "@/lib/firebase-admin";
import { bad } from "../_lib/authz";
import { validateLeadInput } from "@/modules/leads/use-cases";
import { monthKeyFromDate, spamBlockReason } from "@/modules/leads/domain";
import { dedupKey, newLeadBody, newLeadTitle } from "@/modules/notifications/domain";

export async function POST(req: NextRequest) {
  if (!isAdminConfigured()) return bad("Máy chủ chưa cấu hình. Thử lại sau.");
  initAdmin();
  const db = getAdminDb()!;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;

  let input: ReturnType<typeof validateLeadInput>;
  try {
    input = validateLeadInput({
      name: body?.name as string | undefined,
      phone: body?.phone as string | undefined,
      course: body?.course as string | undefined,
      note: body?.note as string | undefined,
    });
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Dữ liệu không hợp lệ.");
  }

  // Resolve org: trỏ đích hoặc lấy org active duy nhất (landing 1-org).
  let orgId = (body?.orgId as string | undefined) ?? "";
  if (orgId) {
    const org = await db.collection("organizations").doc(orgId).get();
    if (!org.exists || org.data()?.active === false) {
      return bad("Trung tâm không tồn tại hoặc tạm ngưng nhận đăng ký.");
    }
  } else {
    const orgs = await db.collection("organizations").where("active", "==", true).get();
    if (orgs.empty) return bad("Trung tâm chưa sẵn sàng nhận đăng ký.");
    if (orgs.size > 1) return bad("Thiếu thông tin trung tâm. Liên hệ trực tiếp để đăng ký.");
    orgId = orgs.docs[0].id;
  }

  // Chống spam theo SĐT.
  const existing = await db
    .collection("leads")
    .where("orgId", "==", orgId)
    .where("phone", "==", input.phone)
    .limit(20)
    .get();
  const samples = existing.docs.map((d) => ({
    status: d.data().status as "new" | "contacted" | "trial" | "won" | "lost",
    createdAt: (d.data().createdAt as string) ?? "",
  }));
  const blocked = spamBlockReason(samples, new Date().toISOString());
  if (blocked) {
    // Vẫn trả ok để không dò được SĐT đã tồn tại hay chưa.
    return NextResponse.json({ ok: true, message: blocked });
  }

  const now = new Date().toISOString();
  const ref = await db.collection("leads").add({
    orgId,
    name: input.name,
    phone: input.phone,
    course: input.course,
    ...(input.note ? { note: input.note } : {}),
    status: "new",
    source: "landing",
    createdMonth: monthKeyFromDate(now),
    createdAt: now,
    updatedAt: now,
  });

  // Báo owner/admin (best-effort, không chặn response).
  try {
    const staff = await db
      .collection("users")
      .where("orgId", "==", orgId)
      .where("role", "in", ["owner", "admin"])
      .get();
    for (const m of staff.docs) {
      const key = dedupKey("new_lead", ref.id, m.id);
      const dup = await db.collection("notifications").where("dedupKey", "==", key).limit(1).get();
      if (!dup.empty) continue;
      await db.collection("notifications").add({
        orgId,
        uid: m.id,
        type: "new_lead",
        title: newLeadTitle(),
        body: newLeadBody(input.name, input.course),
        link: "/dashboard/leads",
        dedupKey: key,
        read: false,
        createdAt: now,
      });
    }
  } catch {}

  return NextResponse.json({
    ok: true,
    message: "Đã nhận đăng ký học thử! Chúng tôi sẽ liên hệ với bạn sớm nhất.",
  });
}
