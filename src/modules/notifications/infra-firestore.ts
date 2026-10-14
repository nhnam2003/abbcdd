// Module notifications — INFRA Firestore (client).
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase-client";
import { identityGetOrgId } from "@/modules/identity/container";
import { nowISO } from "@/shared/kernel/value-object";
import type { ClassNotice, Notification, NotificationDraft, NotifyPrefs } from "./domain";
import type { INoticeRepository, INotificationRepository, IPrefsRepository } from "./ports";

function db() {
  const d = getFirebaseDb();
  if (!d) throw new Error("Chưa cấu hình Firebase.");
  return d;
}

function fromNotif(id: string, data: Record<string, unknown>): Notification {
  return {
    id,
    orgId: data.orgId as string,
    uid: data.uid as string,
    type: data.type as Notification["type"],
    title: data.title as string,
    body: data.body as string,
    link: data.link as string | undefined,
    dedupKey: data.dedupKey as string,
    read: (data.read as boolean) ?? false,
    createdAt: data.createdAt as string,
  };
}

export class FirestoreNotificationRepo implements INotificationRepository {
  async listByUid(uid: string): Promise<Notification[]> {
    const snap = await getDocs(
      query(collection(db(), "notifications"), where("uid", "==", uid), orderBy("createdAt", "desc"), limit(100))
    );
    const orgId = identityGetOrgId();
    return snap.docs
      .map((d) => fromNotif(d.id, d.data()))
      .filter((n) => !orgId || n.orgId === orgId);
  }
  async countUnread(uid: string): Promise<number> {
    return (await this.listByUid(uid)).filter((n) => !n.read).length;
  }
  async createIdempotent(draft: NotificationDraft): Promise<boolean> {
    const dup = await getDocs(
      query(collection(db(), "notifications"), where("dedupKey", "==", draft.dedupKey), limit(1))
    );
    if (!dup.empty) return false;
    await addDoc(collection(db(), "notifications"), { ...draft, createdAt: draft.createdAt ?? nowISO() });
    return true;
  }
  async markRead(uid: string, id: string): Promise<void> {
    const ref = doc(db(), "notifications", id);
    const snap = await getDoc(ref);
    if (!snap.exists || (snap.data()?.uid as string) !== uid) return;
    await updateDoc(ref, { read: true });
  }
  async markAllRead(uid: string): Promise<void> {
    const list = await this.listByUid(uid);
    await Promise.all(list.filter((n) => !n.read).map((n) => updateDoc(doc(db(), "notifications", n.id), { read: true })));
  }
}

export class FirestorePrefsRepo implements IPrefsRepository {
  async get(uid: string): Promise<NotifyPrefs | null> {
    const snap = await getDoc(doc(db(), "notification_prefs", uid));
    if (!snap.exists) return null;
    const v = snap.data() as Record<string, unknown>;
    return {
      uid, orgId: v.orgId as string,
      overdueFee: (v.overdueFee as boolean | undefined) ?? true,
      classTomorrow: (v.classTomorrow as boolean | undefined) ?? true,
      teacherLeave: (v.teacherLeave as boolean | undefined) ?? true,
      paymentProof: (v.paymentProof as boolean | undefined) ?? true,
      autoBill: (v.autoBill as boolean | undefined) ?? true,
      updatedAt: v.updatedAt as string | undefined,
    };
  }
  async save(prefs: NotifyPrefs): Promise<void> {
    await setDoc(doc(db(), "notification_prefs", prefs.uid), { ...prefs, updatedAt: nowISO() }, { merge: true });
  }
}

function fromNotice(id: string, data: Record<string, unknown>): ClassNotice {
  return {
    id,
    orgId: data.orgId as string,
    classId: data.classId as string,
    className: data.className as string,
    date: data.date as string,
    makeupDate: data.makeupDate as string | undefined,
    reason: (data.reason as string) ?? "",
    byUid: data.byUid as string,
    byName: (data.byName as string) ?? "",
    fannedOut: (data.fannedOut as boolean) ?? false,
    createdAt: data.createdAt as string,
  };
}

export class FirestoreNoticeRepo implements INoticeRepository {
  async listByOrg(orgId: string): Promise<ClassNotice[]> {
    const snap = await getDocs(
      query(collection(db(), "class_notices"), where("orgId", "==", orgId), orderBy("createdAt", "desc"), limit(100))
    );
    return snap.docs.map((d) => fromNotice(d.id, d.data()));
  }
  async listUnfanned(orgId: string): Promise<ClassNotice[]> {
    return (await this.listByOrg(orgId)).filter((n) => !n.fannedOut);
  }
  async create(input: Omit<ClassNotice, "id" | "createdAt">): Promise<ClassNotice> {
    const ref = await addDoc(collection(db(), "class_notices"), { ...input, createdAt: nowISO() });
    return { ...input, id: ref.id, createdAt: nowISO() };
  }
  async markFannedOut(id: string): Promise<void> {
    await updateDoc(doc(db(), "class_notices", id), { fannedOut: true });
  }
}
