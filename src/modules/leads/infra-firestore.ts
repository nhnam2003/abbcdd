// Module leads — INFRA Firestore (client, manager đọc pipeline org mình).
import {
  collection,
  getDocs,
  doc,
  query,
  updateDoc,
  where,
  orderBy,
  onSnapshot,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase-client";
import { identityGetOrgId } from "@/modules/identity/container";
import type { Lead, LeadStatus } from "./domain";
import type { ILeadRepository } from "./ports";

function db() {
  const d = getFirebaseDb();
  if (!d) throw new Error("Chưa cấu hình Firebase.");
  return d;
}

function fromDoc(id: string, data: Record<string, unknown>): Lead {
  return {
    id,
    orgId: data.orgId as string | undefined,
    name: data.name as string,
    phone: data.phone as string,
    course: data.course as string,
    note: data.note as string | undefined,
    status: (data.status as LeadStatus) ?? "new",
    consultantUid: data.consultantUid as string | undefined,
    consultantName: data.consultantName as string | undefined,
    trialDate: data.trialDate as string | undefined,
    studentId: data.studentId as string | undefined,
    source: "landing",
    createdMonth: (data.createdMonth as string) ?? (data.createdAt as string ?? "").slice(0, 7),
    createdAt: (data.createdAt as string) ?? "",
    updatedAt: (data.updatedAt as string) ?? "",
  };
}

export class FirestoreLeadRepo implements ILeadRepository {
  private orgQuery() {
    const org = identityGetOrgId();
    if (!org) return null;
    return query(
      collection(db(), "leads"),
      where("orgId", "==", org),
      orderBy("createdAt", "desc")
    );
  }
  async list(): Promise<Lead[]> {
    const q = this.orgQuery();
    if (!q) return [];
    const snap = await getDocs(q);
    return snap.docs.map((d) => fromDoc(d.id, d.data()));
  }
  async update(id: string, patch: Partial<Omit<Lead, "id">>): Promise<void> {
    const payload: Record<string, unknown> = { ...patch, updatedAt: new Date().toISOString() };
    delete payload.id;
    delete payload.orgId;
    delete payload.source;
    delete payload.createdMonth;
    await updateDoc(doc(db(), "leads", id), payload);
  }
  subscribe(cb: (list: Lead[]) => void): () => void {
    const q = this.orgQuery();
    if (!q) {
      cb([]);
      return () => {};
    }
    return onSnapshot(q, (s) => cb(s.docs.map((d) => fromDoc(d.id, d.data()))));
  }
}
