// Seed 4 tài khoản test full flow bill (admin/GV/HV/PH) + lớp demo + link PH-con.
// KHÔNG hardcode: mọi giá trị truyền qua tham số, org chọn từ DB casual.
// Chạy:
//   node scripts/seed-four-roles.mjs --list-orgs
//   node scripts/seed-four-roles.mjs --org <orgId> [--admin-email ..] [--teacher-email ..]
//     [--student-email ..] [--parent-email ..] [--student-phone ..] [--teacher-phone ..]
//     [--class-name ..] [--tuition ..] [--schedule-day ..] [--schedule-time ..]
// - Idempotent: email đã tồn tại → chỉ đảm bảo doc users đúng role/org/link, không đổi password.
// - Password tạm chỉ in ra cho user MỚI — báo user đổi ngay ở /dashboard/profile.

import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());

import { randomBytes } from "crypto";
import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

function mustEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Thiếu env ${name}. Xem .env.example`);
  return v;
}

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--")) return process.argv[i + 1];
  return def;
}
function has(name) {
  return process.argv.includes(`--${name}`);
}

const now = () => new Date().toISOString();

if (getApps().length === 0) {
  initializeApp({
    credential: cert({
      projectId: mustEnv("FIREBASE_PROJECT_ID"),
      clientEmail: mustEnv("FIREBASE_CLIENT_EMAIL"),
      privateKey: mustEnv("FIREBASE_PRIVATE_KEY").replace(/\\n/g, "\n"),
    }),
  });
}
const auth = getAuth();
const db = getFirestore();

function tempPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(10);
  let s = "";
  for (let i = 0; i < 10; i++) s += chars[bytes[i] % chars.length];
  return s;
}

async function ensureUser(email, role, displayName, orgId) {
  let uid;
  let password = null;
  try {
    uid = (await auth.getUserByEmail(email)).uid;
    console.log(`[skip] auth ${email} đã tồn tại — không đổi password`);
  } catch (e) {
    if (e.code !== "auth/user-not-found") throw e;
    password = tempPassword();
    uid = (await auth.createUser({ email, password, displayName })).uid;
    console.log(`[create] auth ${email} (uid=${uid}) password-tam=${password}  <-- đổi ngay sau login`);
  }
  const ref = db.collection("users").doc(uid);
  const snap = await ref.get();
  const base = { email, displayName, role, orgId };
  if (!snap.exists) {
    await ref.set({ ...base, createdAt: now(), serverCreatedAt: FieldValue.serverTimestamp() });
    console.log(`[create] users/${uid} role=${role} org=${orgId}`);
  } else {
    await ref.set(base, { merge: true });
    console.log(`[ensure] users/${uid} role=${role} org=${orgId}`);
  }
  return { uid, password };
}

async function main() {
  if (has("list-orgs")) {
    const snap = await db.collection("organizations").get();
    if (snap.empty) console.log("(chưa có org nào — superadmin tạo ở /superadmin trước)");
    for (const d of snap.docs) {
      console.log(`${d.id}  name=${d.data().name || "?"}  active=${d.data().active}`);
    }
    return;
  }

  const orgId = arg("org", process.env.ORG_ID || "");
  if (!orgId) {
    throw new Error("Thiếu --org <orgId>. Chạy --list-orgs để xem org trong DB.");
  }
  const org = await db.collection("organizations").doc(orgId).get();
  if (!org.exists) throw new Error(`Org ${orgId} không tồn tại trong DB.`);
  console.log(`[org] ${(org.data().name || orgId)} (${orgId}) — dữ liệu thật từ DB`);

  const cfg = {
    adminEmail: arg("admin-email", ""),
    teacherEmail: arg("teacher-email", ""),
    studentEmail: arg("student-email", ""),
    parentEmail: arg("parent-email", ""),
    studentPhone: arg("student-phone", ""),
    teacherPhone: arg("teacher-phone", ""),
    className: arg("class-name", ""),
    tuition: Number(arg("tuition", "")),
    scheduleDay: arg("schedule-day", ""),
    scheduleTime: arg("schedule-time", ""),
  };
  const missing = Object.entries(cfg)
    .filter(([, v]) => v === "" || Number.isNaN(v))
    .map(([k]) => `--${k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}`);
  if (missing.length > 0) {
    throw new Error(`Thiếu tham số: ${missing.join(", ")}. Không dùng giá trị mặc định.`);
  }

  const seeds = [
    { email: cfg.adminEmail, role: "admin", displayName: "Quản Trị Demo" },
    { email: cfg.teacherEmail, role: "teacher", displayName: "Thầy Demo Guitar" },
    { email: cfg.studentEmail, role: "student", displayName: "HV Demo" },
    { email: cfg.parentEmail, role: "parent", displayName: "PH Demo" },
  ];

  const ids = {};
  for (const s of seeds) {
    const r = await ensureUser(s.email, s.role, s.displayName, orgId);
    ids[s.role] = { ...r, email: s.email };
  }

  // Hồ sơ HV: tìm theo SĐT truyền vào (dữ liệu thật, không SĐT cứng).
  let studentId;
  const existedStudent = await db
    .collection("students")
    .where("orgId", "==", orgId)
    .where("phoneNumber", "==", cfg.studentPhone)
    .limit(1)
    .get();
  if (!existedStudent.empty) {
    studentId = existedStudent.docs[0].id;
    console.log(`[skip] students/${studentId} đã có`);
  } else {
    const ref = await db.collection("students").add({
      orgId,
      name: "Học Viên Demo",
      parentName: "PH Demo",
      phoneNumber: cfg.studentPhone,
      email: "",
      guitarLevel: "Cơ bản (Đệm hát)",
      joinDate: now().slice(0, 10),
      createdAt: now(),
      updatedAt: now(),
    });
    studentId = ref.id;
    console.log(`[create] students/${studentId} (HV Demo)`);
  }

  await db.collection("users").doc(ids.student.uid).set({ linkedStudentIds: [studentId] }, { merge: true });
  await db.collection("users").doc(ids.parent.uid).set({ linkedStudentIds: [studentId] }, { merge: true });
  console.log(`[link] student+parent -> ${studentId}`);

  const tSnap = await db.collection("teachers").where("orgId", "==", orgId).where("userId", "==", ids.teacher.uid).limit(1).get();
  if (tSnap.empty) {
    await db.collection("teachers").add({
      orgId,
      userId: ids.teacher.uid,
      name: "Thầy Demo Guitar",
      phone: cfg.teacherPhone,
      email: cfg.teacherEmail,
      specialties: ["Đệm hát"],
      contract: { type: "parttime", from: now().slice(0, 10), to: "", hourlyRate: 200000 },
      availability: [{ dayOfWeek: cfg.scheduleDay, from: cfg.scheduleTime.split("-")[0].trim(), to: cfg.scheduleTime.split("-")[1].trim() }],
      active: true,
      createdAt: now(),
      updatedAt: now(),
    });
    console.log(`[create] teachers/ (userId=${ids.teacher.uid})`);
  } else {
    console.log(`[skip] teachers/${tSnap.docs[0].id} đã có`);
  }

  const cSnap = await db
    .collection("classes")
    .where("orgId", "==", orgId)
    .where("name", "==", cfg.className)
    .limit(1)
    .get();
  if (cSnap.empty) {
    const ref = await db.collection("classes").add({
      orgId,
      name: cfg.className,
      teacherId: ids.teacher.uid,
      teacherName: "Thầy Demo Guitar",
      studentIds: [studentId],
      maxStudents: 12,
      schedule: { dayOfWeek: cfg.scheduleDay, time: cfg.scheduleTime },
      tuitionRate: cfg.tuition,
      active: true,
      createdAt: now(),
      updatedAt: now(),
    });
    console.log(`[create] classes/${ref.id} (${cfg.className})`);
  } else {
    const d = cSnap.docs[0];
    const idsNow = d.data().studentIds || [];
    if (!idsNow.includes(studentId)) {
      await d.ref.update({ studentIds: [...idsNow, studentId], teacherId: ids.teacher.uid });
    }
    console.log(`[skip] classes/${d.id} đã có`);
  }

  console.log("[seed:four] DONE. User mới PHẢI đổi mật khẩu ở /dashboard/profile sau lần login đầu.");
}

main().catch((e) => {
  console.error("[seed:four] FAILED:", e.message);
  process.exit(1);
});
