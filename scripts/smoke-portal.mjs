// Smoke test F2-01 end-to-end. Cần dev server chạy (PORT mặc định 3111).
// Chạy: npm run dev -- --port 3111  (terminal 1) rồi node scripts/smoke-portal.mjs (terminal 2)
// Tạo org + teacher + parent + student + leave, gọi API thật, dọn sạch sau cùng.

import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());

import { initializeApp as initAdmin, cert, getApps as getAdminApps } from "firebase-admin/app";
import { getFirestore as getAdminDb } from "firebase-admin/firestore";
import { getAuth as getAdminAuth } from "firebase-admin/auth";

const PORT = process.env.PORT || "3111";
const BASE = `http://localhost:${PORT}`;

function mustEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Thiếu env ${name}`);
  return v;
}

if (!getAdminApps().length) {
  initAdmin({
    credential: cert({
      projectId: mustEnv("FIREBASE_PROJECT_ID"),
      clientEmail: mustEnv("FIREBASE_CLIENT_EMAIL"),
      privateKey: mustEnv("FIREBASE_PRIVATE_KEY").replace(/\\n/g, "\n"),
    }),
  });
}
const adb = getAdminDb();
const aauth = getAdminAuth();
const API_KEY = mustEnv("NEXT_PUBLIC_FIREBASE_API_KEY");

let failures = 0;
function check(name, cond, extra = "") {
  console.log(`${cond ? "[ok]" : "[FAIL]"} ${name} ${extra}`);
  if (!cond) failures++;
}

async function idTokenFor(uid) {
  const custom = await aauth.createCustomToken(uid);
  const res = await fetch(
    `https://www.googleapis.com/identitytoolkit/v3/relyingparty/verifyCustomToken?key=${API_KEY}`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: custom, returnSecureToken: true }) }
  );
  const data = await res.json();
  if (!data.idToken) throw new Error("Không đổi được idToken: " + JSON.stringify(data).slice(0, 120));
  return data.idToken;
}

async function api(path, token, init) {
  const res = await fetch(BASE + path, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...((init && init.headers) || {}) },
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

async function main() {
  // Fixtures.
  const orgRef = await adb.collection("organizations").add({
    name: "Org Test Portal", active: true, setupCompleted: true, plan: "basic",
    createdAt: new Date().toISOString(),
  });
  const orgId = orgRef.id;
  const stRef = await adb.collection("students").add({
    orgId, name: "Con Test", parentName: "PH Test", phoneNumber: "0900000002",
    guitarLevel: "Cơ bản (Đệm hát)", joinDate: "2026-10-06",
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  });
  const parent = await aauth.createUser({ email: "phtest@example.com", password: "Test12345678" });
  await adb.collection("users").doc(parent.uid).set({
    email: "phtest@example.com", displayName: "PH Test", role: "parent", orgId,
    linkedStudentIds: [stRef.id], createdAt: new Date().toISOString(),
  });
  const teacher = await aauth.createUser({ email: "gvtest@example.com", password: "Test12345678" });
  await adb.collection("users").doc(teacher.uid).set({
    email: "gvtest@example.com", displayName: "GV Test", role: "teacher", orgId,
    createdAt: new Date().toISOString(),
  });
  const other = await aauth.createUser({ email: "other@example.com", password: "Test12345678" });
  await adb.collection("users").doc(other.uid).set({
    email: "other@example.com", displayName: "Other", role: "parent", orgId,
    linkedStudentIds: [], createdAt: new Date().toISOString(),
  });

  try {
    // 1. Parent summary: thấy con mình.
    const pTok = await idTokenFor(parent.uid);
    let r = await api("/api/portal", pTok);
    check("parent summary 200", r.status === 200, `status=${r.status}`);
    check(
      "summary chỉ có con mình",
      r.status === 200 && r.data.students.length === 1 && r.data.students[0].id === stRef.id,
      `students=${r.data?.students?.length}`
    );

    // 2. Parent tạo đơn cho con khác → 403.
    r = await api("/api/portal", pTok, {
      method: "POST",
      body: JSON.stringify({ studentId: "std-khong-phai-con", dateFrom: "2026-10-10", dateTo: "2026-10-11" }),
    });
    check("tạo đơn cho con người khác bị chặn", r.status === 403, `status=${r.status}`);

    // 3. Parent tạo đơn đúng → 200.
    r = await api("/api/portal", pTok, {
      method: "POST",
      body: JSON.stringify({ studentId: stRef.id, dateFrom: "2026-10-10", dateTo: "2026-10-11", reason: "Bận" }),
    });
    check("tạo đơn cho con mình", r.status === 200 && !!r.data?.id, `status=${r.status}`);
    const leaveId = r.data?.id;

    // 4. Parent khác (không link) summary → 400.
    const oTok = await idTokenFor(other.uid);
    r = await api("/api/portal", oTok);
    check("parent không link con nào bị từ chối", r.status === 400, `status=${r.status}`);

    // 5. Teacher thấy đơn chờ duyệt.
    const tTok = await idTokenFor(teacher.uid);
    r = await api("/api/portal/leaves", tTok);
    check("teacher thấy đơn chờ duyệt", r.status === 200 && r.data.leaves.some((l) => l.id === leaveId));

    // 6. Teacher duyệt → ok.
    r = await api("/api/portal", tTok, {
      method: "PATCH",
      body: JSON.stringify({ id: leaveId, status: "approved" }),
    });
    check("teacher duyệt đơn", r.status === 200, `status=${r.status}`);
    const snap = await adb.collection("leave_requests").doc(leaveId).get();
    check("đơn đã approved", snap.data()?.status === "approved");

    // 7. Parent duyệt (trái quyền) → 403.
    r = await api("/api/portal", pTok, {
      method: "PATCH",
      body: JSON.stringify({ id: leaveId, status: "rejected" }),
    });
    check("parent tự duyệt bị chặn", r.status === 403, `status=${r.status}`);
  } finally {
    const batch = adb.batch();
    const docs = await adb.collection("leave_requests").where("orgId", "==", orgId).get();
    docs.forEach((d) => batch.delete(d.ref));
    await batch.commit().catch(() => {});
    await adb.collection("students").doc(stRef.id).delete().catch(() => {});
    for (const u of [parent.uid, teacher.uid, other.uid]) {
      await adb.collection("users").doc(u).delete().catch(() => {});
      await aauth.deleteUser(u).catch(() => {});
    }
    await adb.collection("organizations").doc(orgId).delete().catch(() => {});
    console.log("[cleanup] đã dọn fixtures F2-01");
  }

  if (failures > 0) {
    console.log(`[smoke:portal] FAIL: ${failures} case`);
    process.exit(1);
  }
  console.log("[smoke:portal] OK: portal + phân quyền đúng");
  process.exit(0);
}

main().catch((e) => {
  console.error("[smoke:portal] FAILED:", e.message);
  process.exit(1);
});
