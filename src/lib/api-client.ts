// Client data layer thay NestJS API — gọi Supabase trực tiếp (RLS bảo vệ)
// hoặc Edge Function/RPC cho thao tác service-role/nhiều bước.
// Giữ nguyên shape { members }, { orgs }, { leaves }... để trang không phải sửa.

import { AuthService } from "@/services/auth.service";
import { getSupabaseClient } from "@/lib/supabase-client";
import { sweepNotifications } from "@/modules/notifications/sweep";
import { getNoticeRepo } from "@/modules/notifications/container";
import { dedupKey, proofReviewedBody, proofReviewedTitle } from "@/modules/notifications/domain";
import { validateNoticeInput } from "@/modules/notifications/use-cases";
import { nowISO } from "@/shared/kernel/value-object";

function sb() {
  const client = getSupabaseClient();
  if (!client) throw new Error("Chưa cấu hình Supabase. Kiểm tra .env.local.");
  return client;
}

async function edgeError(error: unknown): Promise<Error> {
  const ctx = (error as { context?: Response }).context;
  if (ctx) {
    const body = (await ctx.json().catch(() => null)) as { error?: string } | null;
    if (body?.error) return new Error(body.error);
  }
  return new Error(error instanceof Error ? error.message : "Lỗi máy chủ.");
}

async function currentProfile(): Promise<{ uid: string; orgId: string | null; role: string }> {
  const client = sb();
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) throw new Error("Chưa đăng nhập.");
  const { data, error } = await client
    .from("users")
    .select("id, org_id, role")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Tài khoản chưa có hồ sơ. Liên hệ quản trị viên.");
  return { uid: data.id as string, orgId: (data.org_id as string | null) ?? null, role: data.role as string };
}

function bodyOf(init?: RequestInit): Record<string, unknown> {
  if (!init?.body) return {};
  try {
    return JSON.parse(String(init.body)) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function apiFetch(path: string, init?: RequestInit): Promise<unknown> {
  const method = (init?.method ?? "GET").toUpperCase();
  const body = bodyOf(init);
  const [rawPath, rawQuery] = path.split("?");
  const query = new URLSearchParams(rawQuery ?? "");
  const parts = rawPath.split("/").filter(Boolean);

  if (parts[0] === "orgs") {
    if (method === "GET") {
      const { data, error } = await sb().from("organizations").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      const { data: users, error: uErr } = await sb().from("users").select("id, org_id");
      if (uErr) throw uErr;
      const counts = new Map<string, number>();
      for (const u of users ?? []) {
        const k = (u as { org_id: string | null }).org_id;
        if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
      }
      return {
        orgs: (data ?? []).map((r) => {
          const v = r as Record<string, unknown>;
          return {
            id: v.id as string,
            name: v.name as string,
            active: (v.active as boolean) ?? true,
            setupCompleted: (v.setup_completed as boolean) ?? false,
            ownerUid: (v.owner_uid as string | null) ?? undefined,
            plan: (v.plan as string | null) ?? undefined,
            members: counts.get(v.id as string) ?? 0,
          };
        }),
        totalUsers: users?.length ?? 0,
      };
    }
    if (method === "POST" && parts.length === 1) {
      const name = String(body.name ?? "").trim();
      if (!name) throw new Error("Nhập tên tổ chức.");
      const { data, error } = await sb()
        .from("organizations")
        .insert({ name, active: true, setup_completed: false, plan: "basic" })
        .select("id")
        .single();
      if (error) throw error;
      return { orgId: (data as { id: string }).id };
    }
    if (method === "PATCH" && parts[1]) {
      const patch: Record<string, unknown> = {};
      if (body.active !== undefined) patch.active = body.active;
      if (body.name !== undefined) patch.name = body.name;
      if (body.setupCompleted !== undefined) patch.setup_completed = body.setupCompleted;
      const { error } = await sb().from("organizations").update(patch).eq("id", parts[1]);
      if (error) throw error;
      return { ok: true };
    }
  }

  if (parts[0] === "members") {
    if (method === "GET" && parts.length === 1) {
      const orgId = query.get("orgId") || (await currentProfile()).orgId;
      if (!orgId) return { members: [] };
      const { data, error } = await sb()
        .from("users")
        .select("id, email, display_name, role, disabled")
        .eq("org_id", orgId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return {
        members: (data ?? []).map((r) => {
          const v = r as Record<string, unknown>;
          return {
            uid: v.id as string,
            email: (v.email as string | null) ?? null,
            displayName: (v.display_name as string | null) ?? null,
            role: (v.role as string | null) ?? null,
            disabled: (v.disabled as boolean) ?? false,
          };
        }),
      };
    }
    if (method === "POST" && parts.length === 1) {
      const { data, error } = await sb().functions.invoke("admin-users", {
        body: {
          email: body.email,
          password: body.password,
          displayName: body.displayName,
          role: body.role,
          orgId: body.orgId,
          linkedStudentIds: body.linkedStudentIds,
        },
      });
      if (error) throw await edgeError(error);
      return data;
    }
    if (method === "PATCH" && parts[1]) {
      const { data, error } = await sb().functions.invoke("admin-users", {
        method: "PATCH",
        body: { uid: parts[1], disabled: body.disabled },
      });
      if (error) throw await edgeError(error);
      return data;
    }
    if (method === "GET" && parts[1] === "students") {
      const me = await currentProfile();
      if (!me.orgId) return { accounts: [] };
      const client = sb();
      const { data: classRows, error: cErr } = await client
        .from("classes")
        .select("id, name, teacher_id, student_ids, active")
        .eq("org_id", me.orgId)
        .eq("active", true);
      if (cErr) throw cErr;
      const classes = (classRows ?? []) as Record<string, unknown>[];
      const mine = me.role === "teacher" ? classes.filter((c) => c.teacher_id === me.uid) : classes;
      const studentIds = new Set<string>();
      for (const c of mine) for (const id of (c.student_ids as string[]) ?? []) studentIds.add(id);

      const { data: users, error: uErr } = await client
        .from("users")
        .select("id, email, display_name, linked_student_ids, can_self_pay")
        .eq("org_id", me.orgId)
        .eq("role", "student");
      if (uErr) throw uErr;
      const accounts = ((users ?? []) as Record<string, unknown>[])
        .filter((u) => {
          const linked = (u.linked_student_ids as string[]) ?? [];
          return linked.some((id) => studentIds.has(id)) || (me.role !== "teacher" && linked.length > 0);
        })
        .map((u) => {
          const linked = (u.linked_student_ids as string[]) ?? [];
          return {
            uid: u.id as string,
            email: (u.email as string | null) ?? null,
            displayName: (u.display_name as string | null) ?? null,
            linkedStudentIds: linked,
            canSelfPay: (u.can_self_pay as boolean) ?? false,
            classNames: mine.filter((c) => ((c.student_ids as string[]) ?? []).some((id) => linked.includes(id))).map((c) => c.name as string),
          };
        });
      return { accounts };
    }
    if (method === "PATCH" && parts[1] === "students" && parts[2] && parts[3] === "self-pay") {
      const { error } = await sb().from("users").update({ can_self_pay: !!body.canSelfPay }).eq("id", parts[2]);
      if (error) throw error;
      return { ok: true };
    }
  }

  if (parts[0] === "portal") {
    if (parts[1] === "summary" && method === "GET") return portalSummary();
    if (parts[1] === "leaves" && method === "GET") {
      const me = await currentProfile();
      if (!me.orgId) return { leaves: [] };
      const { data, error } = await sb()
        .from("leave_requests")
        .select("*")
        .eq("org_id", me.orgId)
        .eq("status", "pending")
        .order("created_at", { ascending: false });
      if (error) throw error;
      const { data: students, error: sErr } = await sb().from("students").select("id, name").eq("org_id", me.orgId);
      if (sErr) throw sErr;
      const names = new Map((students ?? []).map((s) => [(s as { id: string }).id, (s as { name: string }).name]));
      return {
        leaves: (data ?? []).map((r) => {
          const v = r as Record<string, unknown>;
          return {
            id: v.id as string,
            studentId: v.student_id as string,
            studentName: names.get(v.student_id as string) ?? undefined,
            dateFrom: v.date_from as string,
            dateTo: v.date_to as string,
            reason: (v.reason as string | null) ?? undefined,
          };
        }),
      };
    }
    if (parts[1] === "leaves" && method === "POST") {
      const me = await currentProfile();
      if (!me.orgId) throw new Error("Tài khoản chưa thuộc tổ chức nào.");
      const studentId = String(body.studentId ?? "");
      if (!studentId) throw new Error("Thiếu học viên.");
      const { data: cls, error: cErr } = await sb()
        .from("classes")
        .select("id")
        .eq("org_id", me.orgId)
        .contains("student_ids", [studentId])
        .limit(1)
        .maybeSingle();
      if (cErr) throw cErr;
      const { error } = await sb().from("leave_requests").insert({
        org_id: me.orgId,
        student_id: studentId,
        class_id: (cls as { id: string } | null)?.id ?? null,
        date_from: body.dateFrom,
        date_to: body.dateTo,
        reason: String(body.reason ?? ""),
        status: "pending",
        by_uid: me.uid,
      });
      if (error) throw error;
      return { ok: true };
    }
    if (parts[1] === "leaves" && parts[2] && method === "PATCH") {
      const { error } = await sb().rpc("review_leave_request", {
        p_leave_id: parts[2],
        p_status: String(body.status ?? ""),
      });
      if (error) throw error;
      return { ok: true };
    }
    if (parts[1] === "payment-proof" && method === "POST") {
      const { error } = await sb().rpc("submit_payment_proof", {
        p_invoice_id: String(body.invoiceId ?? ""),
        p_proof_url: String(body.proofUrl ?? ""),
      });
      if (error) throw error;
      return { ok: true };
    }
  }

  if (parts[0] === "notifications") {
    if (parts[1] === "sweep" && method === "POST") return sweepNotifications();
    if (parts[1] === "review" && method === "POST") return reviewProof(String(body.invoiceId ?? ""), !!body.approve);
    if (parts[1] === "notice" && method === "POST") return createNotice(body);
  }

  if (parts[0] === "leads") {
    if (parts.length === 1 && method === "POST") {
      const { data, error } = await sb().rpc("submit_lead", {
        p_name: String(body.name ?? ""),
        p_phone: String(body.phone ?? ""),
        p_course: String(body.course ?? ""),
        p_note: body.note ? String(body.note) : null,
        p_org: body.orgId ? String(body.orgId) : null,
      });
      if (error) throw error;
      return data;
    }
    if (parts[1] === "convert" && method === "POST") {
      const { data, error } = await sb().rpc("convert_lead", {
        p_lead_id: String(body.leadId ?? ""),
        p_name: String(body.name ?? ""),
        p_parent_name: String(body.parentName ?? ""),
        p_phone: String(body.phoneNumber ?? ""),
        p_level: body.guitarLevel ? String(body.guitarLevel) : null,
        p_join_date: body.joinDate ? String(body.joinDate) : null,
        p_class_id: body.classId ? String(body.classId) : null,
      });
      if (error) throw error;
      return data;
    }
  }

  throw new Error(`Không hỗ trợ API ${method} ${path}.`);
}

async function portalSummary() {
  const client = sb();
  const me = await currentProfile();
  if (!me.orgId) throw new Error("Tài khoản chưa thuộc tổ chức nào.");
  const { data: profile, error: pErr } = await client
    .from("users")
    .select("linked_student_ids, can_self_pay, role")
    .eq("id", me.uid)
    .maybeSingle();
  if (pErr) throw pErr;
  const linked = ((profile?.linked_student_ids as string[] | null) ?? []).slice();
  if (linked.length === 0) {
    throw new Error("Tài khoản chưa được liên kết với học viên nào. Liên hệ trung tâm.");
  }

  const [orgRes, studentRes, classRes, invRes, sheetRes, matRes, leaveRes, noticeRes] = await Promise.all([
    client.from("organizations").select("*").eq("id", me.orgId).maybeSingle(),
    linked.length ? client.from("students").select("*").in("id", linked).eq("org_id", me.orgId) : Promise.resolve({ data: [], error: null }),
    client.from("classes").select("*").eq("org_id", me.orgId),
    client.from("invoices").select("*").eq("org_id", me.orgId),
    client.from("attendance_sheets").select("*").eq("org_id", me.orgId),
    client.from("materials").select("*").eq("org_id", me.orgId),
    linked.length ? client.from("leave_requests").select("*").eq("org_id", me.orgId).in("student_id", linked) : Promise.resolve({ data: [], error: null }),
    client.from("class_notices").select("*").eq("org_id", me.orgId).order("created_at", { ascending: false }).limit(100),
  ]);
  for (const r of [orgRes, studentRes, classRes, invRes, sheetRes, matRes, leaveRes, noticeRes]) {
    if ((r as { error?: unknown }).error) throw (r as { error: Error }).error;
  }

  const classes = ((classRes.data ?? []) as Record<string, unknown>[]).filter((c) =>
    ((c.student_ids as string[]) ?? []).some((id) => linked.includes(id))
  );
  const classIds = new Set(classes.map((c) => c.id as string));
  const org = orgRes.data as Record<string, unknown> | null;

  return {
    org: org
      ? {
          name: org.name as string,
          logoUrl: (org.logo_url as string | null) ?? undefined,
          bankBin: (org.bank_bin as string | null) ?? undefined,
          accountNumber: (org.account_number as string | null) ?? undefined,
          accountName: (org.account_name as string | null) ?? undefined,
        }
      : null,
    students: ((studentRes.data ?? []) as Record<string, unknown>[]).map((s) => ({
      id: s.id as string,
      name: s.name as string,
      guitarLevel: (s.guitar_level as string) ?? undefined,
    })),
    classes: classes.map((c) => ({
      id: c.id as string,
      name: c.name as string,
      schedule: { dayOfWeek: (c.schedule_day_of_week as string) ?? "", time: (c.schedule_time as string) ?? "" },
      teacherName: (c.teacher_name as string) ?? undefined,
    })),
    invoices: ((invRes.data ?? []) as Record<string, unknown>[])
      .filter((i) => linked.includes(i.student_id as string))
      .map((i) => ({
        id: i.id as string,
        studentId: i.student_id as string,
        month: i.month as string,
        monthKey: i.month_key as string,
        amount: Number(i.amount ?? 0),
        status: i.status as string,
        proofStatus: (i.proof_status as string) ?? "none",
        proofUrl: (i.proof_url as string | null) ?? undefined,
        ownerChecked: (i.owner_checked as boolean | null) ?? undefined,
      })),
    sheets: ((sheetRes.data ?? []) as Record<string, unknown>[])
      .filter((s) => classIds.has(s.class_id as string))
      .map((s) => ({
        id: s.id as string,
        classId: s.class_id as string,
        date: s.date as string,
        records: (s.records as unknown[]) ?? [],
      })),
    materials: ((matRes.data ?? []) as Record<string, unknown>[]).map((m) => ({
      id: m.id as string,
      title: m.title as string,
      url: m.url as string,
    })),
    leaves: ((leaveRes.data ?? []) as Record<string, unknown>[]).map((l) => ({
      id: l.id as string,
      studentId: l.student_id as string,
      dateFrom: l.date_from as string,
      dateTo: l.date_to as string,
      reason: (l.reason as string) ?? "",
      status: l.status as string,
    })),
    notices: ((noticeRes.data ?? []) as Record<string, unknown>[]).map((n) => ({
      id: n.id as string,
      classId: n.class_id as string,
      className: n.class_name as string,
      date: n.date as string,
      makeupDate: (n.makeup_date as string | null) ?? null,
      reason: (n.reason as string) ?? "",
      byName: (n.by_name as string) ?? "",
    })),
    canSelfPay: (profile?.can_self_pay as boolean) ?? false,
  };
}

async function reviewProof(invoiceId: string, approve: boolean) {
  const client = sb();
  const me = await currentProfile();
  if (!me.orgId || !["owner", "admin", "teacher"].includes(me.role)) {
    throw new Error("Chỉ GV/quản lý duyệt biên lai.");
  }
  if (!invoiceId) throw new Error("Thiếu hóa đơn.");
  const { data: inv, error } = await client.from("invoices").select("*").eq("id", invoiceId).maybeSingle();
  if (error) throw error;
  if (!inv) throw new Error("Hóa đơn không tồn tại.");
  const v = inv as Record<string, unknown>;
  if (v.org_id !== me.orgId) throw new Error("Không có quyền.");
  if (v.owner_checked === false) throw new Error("Bill tháng này chủ quán chưa duyệt, chưa thu được.");
  if (v.status !== "pending" || (v.proof_status ?? "none") !== "submitted") {
    throw new Error("Không có biên lai nào đang chờ duyệt.");
  }
  if (me.role === "teacher") {
    const { data: cls } = await client.from("classes").select("teacher_id").eq("id", v.class_id as string).maybeSingle();
    if (!cls || (cls as { teacher_id: string }).teacher_id !== me.uid) {
      throw new Error("Bạn chỉ được duyệt bill lớp mình dạy.");
    }
  }
  const now = nowISO();
  const { error: upErr } = await client
    .from("invoices")
    .update(approve ? { proof_status: "approved", status: "paid", paid_at: now } : { proof_status: "rejected" })
    .eq("id", invoiceId);
  if (upErr) throw upErr;

  const { data: users } = await client
    .from("users")
    .select("id, role, linked_student_ids")
    .eq("org_id", me.orgId)
    .in("role", ["parent", "student"]);
  const { data: prefs } = await client
    .from("notification_prefs")
    .select("uid, payment_proof")
    .eq("org_id", me.orgId);
  const off = new Set(
    (prefs ?? [])
      .filter((p) => (p as { payment_proof: boolean }).payment_proof === false)
      .map((p) => (p as { uid: string }).uid)
  );
  const stamp = (v.proof_submitted_at as string | null) ?? now;
  for (const u of (users ?? []) as Record<string, unknown>[]) {
    const uid = u.id as string;
    const ids = (u.linked_student_ids as string[] | null) ?? (u.role === "student" ? [uid] : []);
    if (!ids.includes(v.student_id as string) || off.has(uid)) continue;
    const { error: nErr } = await client.from("notifications").insert({
      org_id: me.orgId,
      uid,
      type: "payment_proof",
      title: proofReviewedTitle(approve),
      body: proofReviewedBody(v.month as string, Number(v.amount ?? 0), approve),
      link: "/portal",
      dedup_key: dedupKey("payment_proof", `${invoiceId}|${stamp}|${approve ? "ok" : "no"}`, uid),
    });
    if (nErr && nErr.code !== "23505") throw nErr;
  }
  return { ok: true, approved: approve };
}

async function createNotice(input: Record<string, unknown>) {
  const client = sb();
  const me = await currentProfile();
  if (!me.orgId || !["owner", "admin", "teacher"].includes(me.role)) {
    throw new Error("Chỉ GV/quản lý báo nghỉ.");
  }
  validateNoticeInput({
    classId: input.classId as string | undefined,
    date: input.date as string | undefined,
    makeupDate: input.makeupDate as string | undefined,
    reason: input.reason as string | undefined,
  });
  const classId = String(input.classId);
  const { data: cls, error } = await client
    .from("classes")
    .select("id, name, teacher_id, teacher_name, org_id")
    .eq("id", classId)
    .maybeSingle();
  if (error) throw error;
  if (!cls) throw new Error("Lớp không tồn tại.");
  const c = cls as Record<string, unknown>;
  if (c.org_id !== me.orgId) throw new Error("Không có quyền.");
  if (me.role === "teacher" && c.teacher_id !== me.uid) {
    throw new Error("Bạn chỉ được báo nghỉ lớp mình dạy.");
  }
  const { data: profile } = await client.from("users").select("display_name").eq("id", me.uid).maybeSingle();
  const notice = await getNoticeRepo().create({
    orgId: me.orgId,
    classId,
    className: c.name as string,
    date: String(input.date),
    makeupDate: input.makeupDate ? String(input.makeupDate) : undefined,
    reason: String(input.reason ?? "").slice(0, 500),
    byUid: me.uid,
    byName: (profile?.display_name as string | null) ?? (c.teacher_name as string) ?? "",
    fannedOut: false,
  });
  return { id: notice.id };
}

export function apiUrl(path: string): string {
  return path;
}

export async function authReady(): Promise<boolean> {
  return (await AuthService.getIdToken()) !== null;
}
