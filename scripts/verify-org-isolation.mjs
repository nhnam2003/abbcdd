// Verify cách ly org M0-02 (task M0-04 một phần). Chạy: npm run verify:org
// - Tạo org-test + user + 1 student (dọn sạch sau khi xong, prod không dính rác)
// - Test user org-test: đọc doc org mình OK, đọc doc org May DENIED, list không lẫn
// - Owner org May (custom token, không cần password): list đủ 7 HV, đọc doc org-test DENIED

import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());

import { initializeApp as initAdmin, cert, getApps as getAdminApps } from "firebase-admin/app";
import { getFirestore as getAdminDb } from "firebase-admin/firestore";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { initializeApp } from "firebase/app";
import { getAuth, signInWithCustomToken } from "firebase/auth";
import { getFirestore, doc, getDoc, collection, getDocs, query, where } from "firebase/firestore";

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

const app = initializeApp({
  apiKey: mustEnv("NEXT_PUBLIC_FIREBASE_API_KEY"),
  authDomain: mustEnv("NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN"),
  projectId: mustEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID"),
  storageBucket: mustEnv("NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET"),
  messagingSenderId: mustEnv("NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID"),
  appId: mustEnv("NEXT_PUBLIC_FIREBASE_APP_ID"),
});
const auth = getAuth(app);
const db = getFirestore(app);

const TEST_ORG = "org-test-iso";
const TEST_EMAIL = "testiso@mayguitar.com";
let failures = 0;

function check(name, cond) {
  console.log(`${cond ? "[ok]" : "[FAIL]"} ${name}`);
  if (!cond) failures++;
}

async function clientAs(uid) {
  const token = await aauth.createCustomToken(uid);
  await signInWithCustomToken(auth, token);
}

async function main() {
  // Setup: org-test + user + 1 student.
  await adb.collection("organizations").doc(TEST_ORG).set({
    name: "Org Test Cách Ly", active: true, setupCompleted: true, plan: "basic",
    createdAt: new Date().toISOString(),
  });
  let testUid;
  try {
    testUid = (await aauth.getUserByEmail(TEST_EMAIL)).uid;
  } catch (e) {
    if (e.code !== "auth/user-not-found") throw e;
    testUid = (await aauth.createUser({ email: TEST_EMAIL, password: "Test12345678" })).uid;
  }
  await adb.collection("users").doc(testUid).set({
    email: TEST_EMAIL, displayName: "Test Iso", role: "teacher", orgId: TEST_ORG,
    createdAt: new Date().toISOString(),
  });
  const testStudentRef = await adb.collection("students").add({
    orgId: TEST_ORG, name: "Test Iso Student", parentName: "PH Test",
    phoneNumber: "0900000001", guitarLevel: "Cơ bản (Đệm hát)", joinDate: "2026-10-05",
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  });
  const mayStudentSnap = await adb.collection("students").where("orgId", "==", "org-may-guitar").limit(1).get();
  const mayStudentId = mayStudentSnap.docs[0].id;

  try {
    // 1. Test user: đọc doc org mình OK.
    await clientAs(testUid);
    const own = await getDoc(doc(db, "students", testStudentRef.id));
    check("teacher org-test đọc student org mình", own.exists());

    // 2. Test user: đọc doc org May DENIED.
    let denied = false;
    try {
      await getDoc(doc(db, "students", mayStudentId));
    } catch (e) {
      denied = e.code === "permission-denied";
    }
    check("teacher org-test đọc student org May bị denied", denied);

    // 3. Test user: list org mình (query ràng buộc org) chỉ thấy 1.
    const ownList = await getDocs(
      query(collection(db, "students"), where("orgId", "==", TEST_ORG))
    );
    const ownIds = ownList.docs.map((d) => d.id);
    check("list org-test thấy đúng doc mình", ownIds.includes(testStudentRef.id));

    // 3b. Test user: query không ràng buộc org → bị denied (đúng thiết kế rules).
    let unboundedDenied = false;
    try {
      await getDocs(collection(db, "students"));
    } catch (e) {
      unboundedDenied = e.code === "permission-denied";
    }
    check("list không ràng buộc org bị denied", unboundedDenied);

    // 4. Owner May: list đủ + đọc chéo denied.
    const owner = await aauth.getUserByEmail("admin@mayguitar.com");
    await clientAs(owner.uid);
    const mayList = await getDocs(
      query(collection(db, "students"), where("orgId", "==", "org-may-guitar"))
    );
    check(`owner May list đủ 7 HV (thấy ${mayList.size})`, mayList.size === 7);
    let denied2 = false;
    try {
      await getDoc(doc(db, "students", testStudentRef.id));
    } catch (e) {
      denied2 = e.code === "permission-denied";
    }
    check("owner May đọc student org-test bị denied", denied2);
  } finally {
    // Cleanup: không để rác test trên prod.
    await adb.collection("students").doc(testStudentRef.id).delete().catch(() => {});
    await adb.collection("users").doc(testUid).delete().catch(() => {});
    await aauth.deleteUser(testUid).catch(() => {});
    await adb.collection("organizations").doc(TEST_ORG).delete().catch(() => {});
    console.log("[cleanup] đã xóa org-test + user test");
  }

  if (failures > 0) {
    console.log(`[verify:org] FAIL: ${failures} case`);
    process.exit(1);
  }
  console.log("[verify:org] OK: cách ly 2 chiều đúng");
  process.exit(0);
}

main().catch((e) => {
  console.error("[verify:org] FAILED:", e.message);
  process.exit(1);
});
