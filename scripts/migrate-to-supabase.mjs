// Migrate toàn bộ dữ liệu Firebase (Firestore + Auth) → Supabase Postgres + Auth.
// Chạy: npm run migrate:supabase
// - Idempotent: upsert theo id; auth user khớp theo email.
// - users.id đổi từ Firebase UID → Supabase UUID, script map lại mọi khoá ngoại.
// - Mật khẩu Firebase không chuyển được: user mới nhận mật khẩu tạm in ra console.
//
// Env cần: FIREBASE_* (như scripts cũ) + NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY.

import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());

import { randomBytes } from "crypto";
import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { createClient } from "@supabase/supabase-js";

function mustEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Thiếu env ${name}. Xem .env.example`);
  return v;
}

const projectId = mustEnv("FIREBASE_PROJECT_ID");
const clientEmail = mustEnv("FIREBASE_CLIENT_EMAIL");
const privateKey = mustEnv("FIREBASE_PRIVATE_KEY").replace(/\\n/g, "\n");
const supabaseUrl = mustEnv("NEXT_PUBLIC_SUPABASE_URL");
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
if (!serviceKey) throw new Error("Thiếu env SUPABASE_SERVICE_ROLE_KEY (Dashboard > Settings > API).");

if (getApps().length === 0) {
  initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
}
const db = getFirestore();
const sb = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

const toIso = (v) => {
  if (v == null) return null;
  if (typeof v === "string") return v;
  if (typeof v?.toDate === "function") return v.toDate().toISOString();
  if (typeof v?._seconds === "number") return new Date(v._seconds * 1000).toISOString();
  if (v instanceof Date) return v.toISOString();
  return null;
};

const toDate = (v) => {
  const iso = toIso(v);
  return iso ? iso.slice(0, 10) : null;
};

function tempPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(12);
  let s = "";
  for (let i = 0; i < 12; i++) s += chars[bytes[i] % chars.length];
  return s;
}

async function readCollection(name) {
  const snap = await db.collection(name).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function upsert(table, rows, onConflict = "id") {
  let done = 0;
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    if (chunk.length === 0) continue;
    const { error } = await sb.from(table).upsert(chunk, { onConflict });
    if (error) throw new Error(`${table} [${i}]: ${error.message}`);
    done += chunk.length;
  }
  console.log(`[ok] ${table}: ${done} dòng`);
  return done;
}

async function main() {
  console.log(`[migrate] firebase=${projectId} → supabase=${supabaseUrl}`);

  // 1) Auth users: khớp email, tạo mới khi chưa có.
  const fireUsers = await readCollection("users");
  const existingAuth = new Map();
  for (let page = 1; ; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const u of data.users) if (u.email) existingAuth.set(u.email.toLowerCase(), u.id);
    if (data.users.length < 1000) break;
  }

  const uidMap = new Map();
  const tempPasswords = [];
  for (const u of fireUsers) {
    const email = String(u.email ?? "").trim().toLowerCase();
    if (!email) {
      console.warn(`[skip] users/${u.id} không có email — bỏ qua auth, giữ mapping null`);
      continue;
    }
    const found = existingAuth.get(email);
    if (found) {
      uidMap.set(u.id, found);
      console.log(`[auth] ${email} đã tồn tại → ${found}`);
      continue;
    }
    const password = tempPassword();
    const { data, error } = await sb.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: u.displayName ?? email.split("@")[0] },
    });
    if (error || !data.user) throw new Error(`Tạo auth ${email}: ${error?.message}`);
    uidMap.set(u.id, data.user.id);
    existingAuth.set(email, data.user.id);
    tempPasswords.push({ email, password });
    console.log(`[auth] tạo ${email} → ${data.user.id}`);
  }

  const uid = (old) => (old && uidMap.has(old) ? uidMap.get(old) : null);

  // 2) Organizations (giữ nguyên id text).
  const organizations = await readCollection("organizations");
  await upsert(
    "organizations",
    organizations.map((o) => ({
      id: o.id,
      name: o.name ?? "Tổ chức",
      active: o.active ?? true,
      setup_completed: o.setupCompleted ?? false,
      logo_url: o.logoUrl ?? null,
      banner_url: o.bannerUrl ?? null,
      address: o.address ?? null,
      phone: o.phone ?? null,
      plan: o.plan ?? null,
      owner_uid: uid(o.ownerUid),
      bank_bin: o.bankBin ?? null,
      account_number: o.accountNumber ?? null,
      account_name: o.accountName ?? null,
      auto_invoice_month: o.autoInvoiceMonth ?? null,
      created_at: toIso(o.createdAt) ?? undefined,
    }))
  );

  const defaultOrg = organizations[0]?.id ?? null;
  const org = (v) => v ?? defaultOrg;
  if (!defaultOrg) console.warn("[warn] Chưa có organizations — các bảng sẽ thiếu org_id và có thể fail.");

  // 3) Users profile.
  await upsert(
    "users",
    fireUsers
      .filter((u) => uidMap.has(u.id))
      .map((u) => ({
        id: uid(u.id),
        email: u.email ?? null,
        display_name: u.displayName ?? null,
        role: u.role ?? "student",
        org_id: org(u.orgId),
        linked_student_ids: u.linkedStudentIds ?? [],
        can_self_pay: u.canSelfPay ?? false,
        phone_number: u.phoneNumber ?? null,
        disabled: u.disabled ?? false,
        created_at: toIso(u.createdAt) ?? undefined,
      }))
      .filter((u) => u.org_id)
  );

  // 4) Students.
  const students = await readCollection("students");
  await upsert(
    "students",
    students
      .map((s) => ({
        id: s.id,
        org_id: org(s.orgId),
        name: s.name,
        parent_name: s.parentName ?? "",
        phone_number: s.phoneNumber ?? "",
        guitar_level: s.guitarLevel ?? "",
        join_date: toDate(s.joinDate),
        email: s.email ?? null,
        birth_date: toDate(s.birthDate),
        address: s.address ?? null,
        note: s.note ?? null,
        avatar_url: s.avatarUrl ?? null,
        created_at: toIso(s.createdAt) ?? undefined,
        updated_at: toIso(s.updatedAt) ?? undefined,
      }))
      .filter((s) => s.org_id && s.join_date)
  );

  // 5) Teachers.
  const teachers = await readCollection("teachers");
  await upsert(
    "teachers",
    teachers
      .map((t) => ({
        id: t.id,
        org_id: org(t.orgId),
        user_id: uid(t.userId),
        name: t.name,
        phone: t.phone ?? "",
        email: t.email ?? null,
        specialties: t.specialties ?? [],
        contract: t.contract ?? {},
        availability: t.availability ?? [],
        active: t.active ?? true,
        created_at: toIso(t.createdAt) ?? undefined,
        updated_at: toIso(t.updatedAt) ?? undefined,
      }))
      .filter((t) => t.org_id)
  );

  // 6) Classes.
  const classes = await readCollection("classes");
  await upsert(
    "classes",
    classes
      .map((c) => ({
        id: c.id,
        org_id: org(c.orgId),
        name: c.name,
        teacher_id: uid(c.teacherId) ?? c.teacherId ?? "",
        teacher_name: c.teacherName ?? "",
        student_ids: c.studentIds ?? [],
        schedule_day_of_week: c.schedule?.dayOfWeek ?? "",
        schedule_time: c.schedule?.time ?? "",
        tuition_rate: c.tuitionRate ?? 0,
        active: c.active ?? true,
        max_students: c.maxStudents ?? null,
        branch_id: c.branchId ?? null,
        created_at: toIso(c.createdAt) ?? undefined,
        updated_at: toIso(c.updatedAt) ?? undefined,
      }))
      .filter((c) => c.org_id)
  );

  // 7) Enrollments.
  const enrollments = await readCollection("enrollments");
  await upsert(
    "enrollments",
    enrollments
      .map((e) => ({
        id: e.id,
        org_id: org(e.orgId),
        student_id: e.studentId,
        student_name: e.studentName ?? "",
        class_id: e.classId,
        class_name: e.className ?? "",
        status: e.status ?? "active",
        from_date: toDate(e.from),
        to_date: toDate(e.to),
        reason: e.reason ?? null,
        created_at: toIso(e.createdAt) ?? undefined,
        updated_at: toIso(e.updatedAt) ?? undefined,
      }))
      .filter((e) => e.org_id && e.from_date)
  );

  // 8) Attendance.
  const sheets = await readCollection("attendance_sheets");
  await upsert(
    "attendance_sheets",
    sheets
      .map((s) => ({
        id: s.id,
        org_id: org(s.orgId),
        class_id: s.classId,
        date: toDate(s.date),
        month_key: s.monthKey ?? String(s.date ?? "").slice(0, 7),
        records: s.records ?? [],
        updated_by: uid(s.updatedBy),
        created_at: toIso(s.createdAt) ?? undefined,
        updated_at: toIso(s.updatedAt) ?? undefined,
      }))
      .filter((s) => s.org_id && s.class_id && s.date)
  );

  // 9) Packages + ledger.
  const packages = await readCollection("packages");
  await upsert(
    "packages",
    packages
      .map((p) => ({
        id: p.id,
        org_id: org(p.orgId),
        student_id: p.studentId,
        student_name: p.studentName ?? "",
        class_id: p.classId ?? null,
        total_sessions: p.totalSessions ?? 0,
        used_sessions: p.usedSessions ?? 0,
        price: p.price ?? 0,
        start_date: toDate(p.startDate),
        expiry_date: toDate(p.expiryDate),
        created_at: toIso(p.createdAt) ?? undefined,
      }))
      .filter((p) => p.org_id && p.student_id && p.start_date && p.expiry_date)
  );

  const ledger = await readCollection("packageLedger");
  await upsert(
    "package_ledger",
    ledger
      .map((e) => ({
        id: e.id,
        org_id: org(e.orgId),
        package_id: e.packageId ?? null,
        student_id: e.studentId,
        sheet_id: e.sheetId ?? null,
        date: toDate(e.date),
        deducted: e.deducted ?? 0,
        reason: e.reason ?? "",
        created_at: toIso(e.createdAt) ?? undefined,
      }))
      .filter((e) => e.org_id && e.student_id && e.date)
  );

  // 10) Invoices + print logs.
  const invoices = await readCollection("invoices");
  await upsert(
    "invoices",
    invoices
      .map((v) => ({
        id: v.id,
        org_id: org(v.orgId),
        student_id: v.studentId,
        student_name: v.studentName ?? "",
        class_id: v.classId,
        class_name: v.className ?? "",
        month: v.month ?? "",
        month_key: v.monthKey ?? "",
        amount: v.amount ?? 0,
        discount: v.discount ?? null,
        payment_method: v.paymentMethod ?? null,
        status: v.status ?? "pending",
        paid_at: toIso(v.paidAt),
        created_by_uid: uid(v.createdByUid),
        owner_checked: v.ownerChecked ?? null,
        proof_url: v.proofUrl ?? null,
        proof_status: v.proofStatus ?? "none",
        proof_submitted_at: toIso(v.proofSubmittedAt),
        created_at: toIso(v.createdAt) ?? undefined,
        updated_at: toIso(v.updatedAt) ?? undefined,
      }))
      .filter((v) => v.org_id && v.student_id && v.class_id && v.month_key)
  );

  const printLogs = await readCollection("print_logs");
  await upsert(
    "print_logs",
    printLogs
      .map((l) => ({
        id: l.id,
        org_id: org(l.orgId),
        invoice_id: l.invoiceId ?? null,
        by_uid: uid(l.byUid),
        created_at: toIso(l.at ?? l.createdAt) ?? undefined,
      }))
      .filter((l) => l.org_id)
  );

  // 11) Payrolls + advances.
  const payrolls = await readCollection("payrolls");
  await upsert(
    "payrolls",
    payrolls
      .map((p) => ({
        id: p.id,
        org_id: org(p.orgId),
        teacher_id: p.teacherId,
        teacher_name: p.teacherName ?? "",
        month_key: p.monthKey,
        sessions: p.sessions ?? 0,
        expected_sessions: p.expectedSessions ?? 0,
        missing_sessions: p.missingSessions ?? 0,
        hourly_rate: p.hourlyRate ?? 0,
        session_hours: p.sessionHours ?? 1.5,
        base_pay: p.basePay ?? 0,
        bonus: p.bonus ?? 0,
        advances: p.advances ?? 0,
        advance_ids: p.advanceIds ?? [],
        total: p.total ?? 0,
        status: p.status ?? "draft",
        approved_by: uid(p.approvedBy),
        paid_at: toIso(p.paidAt),
        created_at: toIso(p.createdAt) ?? undefined,
        updated_at: toIso(p.updatedAt) ?? undefined,
      }))
      .filter((p) => p.org_id && p.teacher_id && p.month_key)
  );

  const advances = await readCollection("advances");
  await upsert(
    "advances",
    advances
      .map((a) => ({
        id: a.id,
        org_id: org(a.orgId),
        teacher_id: a.teacherId,
        teacher_name: a.teacherName ?? "",
        amount: a.amount ?? 0,
        date: toDate(a.date),
        note: a.note ?? "",
        deducted: a.deducted ?? false,
        deducted_in: a.deductedIn ?? null,
        created_at: toIso(a.createdAt) ?? undefined,
      }))
      .filter((a) => a.org_id && a.teacher_id && a.date)
  );

  // 12) Notifications + prefs.
  const notifications = await readCollection("notifications");
  await upsert(
    "notifications",
    notifications
      .map((n) => ({
        id: n.id,
        org_id: org(n.orgId),
        uid: uid(n.uid),
        type: n.type,
        title: n.title ?? "",
        body: n.body ?? "",
        link: n.link ?? null,
        dedup_key: n.dedupKey ?? n.id,
        read: n.read ?? false,
        created_at: toIso(n.createdAt) ?? undefined,
      }))
      .filter((n) => n.org_id && n.uid)
  );

  const prefs = await readCollection("notification_prefs");
  await upsert(
    "notification_prefs",
    prefs
      .map((p) => ({
        uid: uid(p.id ?? p.uid),
        org_id: org(p.orgId),
        overdue_fee: p.overdueFee ?? true,
        class_tomorrow: p.classTomorrow ?? true,
        teacher_leave: p.teacherLeave ?? true,
        payment_proof: p.paymentProof ?? true,
        auto_bill: p.autoBill ?? true,
        updated_at: toIso(p.updatedAt) ?? undefined,
      }))
      .filter((p) => p.uid && p.org_id),
    "uid"
  );

  // 13) Notices + leave requests.
  const notices = await readCollection("class_notices");
  await upsert(
    "class_notices",
    notices
      .map((n) => ({
        id: n.id,
        org_id: org(n.orgId),
        class_id: n.classId,
        class_name: n.className ?? "",
        date: toDate(n.date),
        makeup_date: toDate(n.makeupDate),
        reason: n.reason ?? "",
        by_uid: uid(n.byUid),
        by_name: n.byName ?? "",
        fanned_out: n.fannedOut ?? false,
        created_at: toIso(n.createdAt) ?? undefined,
      }))
      .filter((n) => n.org_id && n.class_id && n.date)
  );

  const leaves = await readCollection("leave_requests");
  await upsert(
    "leave_requests",
    leaves
      .map((l) => ({
        id: l.id,
        org_id: org(l.orgId),
        student_id: l.studentId,
        class_id: l.classId ?? null,
        date_from: toDate(l.dateFrom),
        date_to: toDate(l.dateTo),
        reason: l.reason ?? "",
        status: l.status ?? "pending",
        by_uid: uid(l.byUid),
        created_at: toIso(l.createdAt) ?? undefined,
      }))
      .filter((l) => l.org_id && l.student_id && l.date_from && l.date_to)
  );

  // 14) Leads + materials.
  const leads = await readCollection("leads");
  await upsert(
    "leads",
    leads
      .map((l) => ({
        id: l.id,
        org_id: org(l.orgId),
        name: l.name,
        phone: l.phone,
        course: l.course ?? "",
        note: l.note ?? null,
        status: l.status ?? "new",
        consultant_uid: uid(l.consultantUid),
        consultant_name: l.consultantName ?? null,
        trial_date: toDate(l.trialDate),
        student_id: l.studentId ?? null,
        source: l.source ?? "landing",
        created_month: l.createdMonth ?? String(toIso(l.createdAt) ?? "").slice(0, 7),
        created_at: toIso(l.createdAt) ?? undefined,
        updated_at: toIso(l.updatedAt) ?? undefined,
      }))
      .filter((l) => l.org_id)
  );

  const materials = await readCollection("materials");
  await upsert(
    "materials",
    materials
      .map((m) => ({
        id: m.id,
        org_id: org(m.orgId),
        title: m.title,
        url: m.url,
        created_at: toIso(m.createdAt) ?? undefined,
      }))
      .filter((m) => m.org_id)
  );

  console.log("\n=== Xong ===");
  if (tempPasswords.length > 0) {
    console.log("Mật khẩu tạm (đổi ngay sau khi đăng nhập):");
    for (const p of tempPasswords) console.log(`  ${p.email}  ${p.password}`);
  }
}

main().catch((e) => {
  console.error("[fail]", e);
  process.exit(1);
});
