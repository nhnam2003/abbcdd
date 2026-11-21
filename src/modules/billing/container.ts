// Module billing — PORTS + USE-CASES + INFRA + CONTAINER gộp gọn (vẫn tách domain).
// Giữ Clean: UI chỉ gọi container/use-cases, không import Supabase trực tiếp.

import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase-client";
import { identityGetOrgId } from "@/modules/identity/container";
import { PermissionError } from "@/shared/kernel/result";
import { nowISO } from "@/shared/kernel/value-object";
import { ConflictError } from "@/shared/kernel/result";
import { validateInvoiceInput, type Invoice, type InvoiceStatus, type ProofStatus } from "./domain";

export interface IInvoiceRepository {
  list(): Promise<Invoice[]>;
  listByStudent(studentId: string): Promise<Invoice[]>;
  create(input: Omit<Invoice, "id">): Promise<Invoice>;
  update(id: string, patch: Partial<Omit<Invoice, "id">>): Promise<void>;
  updateStatus(id: string, status: InvoiceStatus): Promise<void>;
  delete(id: string): Promise<void>;
  subscribe(cb: (list: Invoice[]) => void): () => void;
}

function sb() {
  const c = getSupabaseClient();
  if (!c) throw new Error("Chưa cấu hình Supabase.");
  return c;
}

function fromDoc(data: Record<string, unknown>): Invoice {
  const month = data.month as string;
  return {
    id: data.id as string, orgId: data.org_id as string | undefined,
    studentId: data.student_id as string, studentName: data.student_name as string,
    classId: data.class_id as string, className: data.class_name as string, month,
    monthKey: (data.month_key as string) ?? month, amount: Number(data.amount ?? 0),
    discount: data.discount == null ? undefined : Number(data.discount),
    paymentMethod: (data.payment_method as string | null) ?? undefined,
    status: data.status as InvoiceStatus, paidAt: (data.paid_at as string | null) ?? undefined,
    createdAt: data.created_at as string | undefined,
    createdByUid: (data.created_by_uid as string | null) ?? undefined,
    ownerChecked: (data.owner_checked as boolean | null) ?? undefined,
    proofUrl: (data.proof_url as string | null) ?? undefined,
    proofStatus: (data.proof_status as Invoice["proofStatus"]) ?? "none",
    proofSubmittedAt: (data.proof_submitted_at as string | null) ?? undefined,
  };
}

function toRow(patch: Partial<Omit<Invoice, "id">>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (patch.studentId !== undefined) row.student_id = patch.studentId;
  if (patch.studentName !== undefined) row.student_name = patch.studentName;
  if (patch.classId !== undefined) row.class_id = patch.classId;
  if (patch.className !== undefined) row.class_name = patch.className;
  if (patch.month !== undefined) row.month = patch.month;
  if (patch.monthKey !== undefined) row.month_key = patch.monthKey;
  if (patch.amount !== undefined) row.amount = patch.amount;
  if (patch.discount !== undefined) row.discount = patch.discount;
  if (patch.paymentMethod !== undefined) row.payment_method = patch.paymentMethod;
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.paidAt !== undefined) row.paid_at = patch.paidAt;
  if (patch.createdByUid !== undefined) row.created_by_uid = patch.createdByUid;
  if (patch.ownerChecked !== undefined) row.owner_checked = patch.ownerChecked;
  if (patch.proofUrl !== undefined) row.proof_url = patch.proofUrl;
  if (patch.proofStatus !== undefined) row.proof_status = patch.proofStatus;
  if (patch.proofSubmittedAt !== undefined) row.proof_submitted_at = patch.proofSubmittedAt;
  return row;
}

const I_KEY = "may_guitar_invoices";
function readLocal(): Invoice[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(I_KEY) ?? "[]") as Invoice[]; } catch { return []; }
}
function writeLocal(v: Invoice[]): void {
  try { localStorage.setItem(I_KEY, JSON.stringify(v)); } catch {}
}

class SupabaseInvoiceRepo implements IInvoiceRepository {
  async list(): Promise<Invoice[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const { data, error } = await sb().from("invoices").select("*").eq("org_id", org).order("month_key", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => fromDoc(r as Record<string, unknown>));
  }
  async listByStudent(sid: string): Promise<Invoice[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const { data, error } = await sb().from("invoices").select("*").eq("org_id", org).eq("student_id", sid).order("month_key", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => fromDoc(r as Record<string, unknown>));
  }
  async create(input: Omit<Invoice, "id">): Promise<Invoice> {
    const org = identityGetOrgId();
    if (!org) throw new PermissionError("Tài khoản chưa thuộc tổ chức nào. Liên hệ quản trị viên.");
    const { data: dup } = await sb().from("invoices").select("id").eq("org_id", org).eq("student_id", input.studentId).eq("class_id", input.classId).eq("month_key", input.monthKey).maybeSingle();
    if (dup) throw new ConflictError(`Đã có hóa đơn tháng ${input.month} cho học viên này.`);
    const row = { ...toRow(input), org_id: org };
    const { data, error } = await sb().from("invoices").insert(row).select("*").single();
    if (error) throw error;
    return fromDoc(data as Record<string, unknown>);
  }
  async update(id: string, patch: Partial<Omit<Invoice, "id">>): Promise<void> {
    const { error } = await sb().from("invoices").update(toRow(patch)).eq("id", id);
    if (error) throw error;
  }
  async updateStatus(id: string, status: InvoiceStatus): Promise<void> {
    const { error } = await sb().from("invoices").update({ status, paid_at: status === "paid" ? new Date().toISOString() : null }).eq("id", id);
    if (error) throw error;
  }
  async delete(id: string): Promise<void> {
    const { error } = await sb().from("invoices").delete().eq("id", id);
    if (error) throw error;
  }
  subscribe(cb: (list: Invoice[]) => void): () => void {
    const org = identityGetOrgId();
    if (!org) {
      cb([]);
      return () => {};
    }
    const client = sb();
    const reload = () => {
      void this.list().then(cb).catch(() => cb([]));
    };
    const ch = client
      .channel(`invoices-${org}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "invoices", filter: `org_id=eq.${org}` }, reload)
      .subscribe();
    reload();
    return () => {
      void client.removeChannel(ch);
    };
  }
}

class LocalInvoiceRepo implements IInvoiceRepository {
  async list(): Promise<Invoice[]> {
    return [...readLocal()].sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }
  async listByStudent(sid: string): Promise<Invoice[]> {
    return readLocal().filter((i) => i.studentId === sid);
  }
  async create(input: Omit<Invoice, "id">): Promise<Invoice> {
    const created = { ...input, id: `inv-${Date.now()}` };
    writeLocal([created, ...readLocal()]);
    return created;
  }
  async update(id: string, patch: Partial<Omit<Invoice, "id">>): Promise<void> {
    writeLocal(readLocal().map((i) => (i.id === id ? { ...i, ...patch } : i)));
  }
  async updateStatus(id: string, status: InvoiceStatus): Promise<void> {
    return this.update(id, { status, paidAt: status === "paid" ? new Date().toISOString() : undefined });
  }
  async delete(id: string): Promise<void> {
    writeLocal(readLocal().filter((i) => i.id !== id));
  }
  subscribe(cb: (list: Invoice[]) => void): () => void {
    cb(readLocal());
    return () => {};
  }
}

function isCloudEnabled(): boolean {
  return isSupabaseConfigured() && getSupabaseClient() !== null;
}

let repo: IInvoiceRepository | null = null;
export function getInvoiceRepo(): IInvoiceRepository {
  if (repo) return repo;
  if (!isCloudEnabled()) {
    repo = new LocalInvoiceRepo();
    return repo;
  }
  const cloud = new SupabaseInvoiceRepo();
  const local = new LocalInvoiceRepo();
  repo = {
    async list() {
      try {
        const l = await cloud.list();
        writeLocal(l);
        return scoped(l);
      } catch { return local.list(); }
    },
    listByStudent: async (sid) => {
      const l = await cloud.listByStudent(sid).catch(() => local.listByStudent(sid));
      return scoped(l);
    },
    async create(input) {
      const { month, monthKey } = validateInvoiceInput(input);
      const orgId = identityGetOrgId();
      if (!orgId) throw new PermissionError("Tài khoản chưa thuộc tổ chức nào. Liên hệ quản trị viên.");
      try { return await cloud.create({ ...input, month, monthKey, orgId }); }
      catch {
        // Offline → queue để flush sau (P3-05), vẫn trả về bản local tạm.
        const { enqueueInvoiceCreate } = await import("@/shared/infra/cache/offline-queue");
        enqueueInvoiceCreate({ ...input, month, monthKey, orgId, createdAt: nowISO() });
        return local.create({ ...input, month, monthKey, orgId });
      }
    },
    update: async (id, p) => {
      await assertSameOrg(async () => {
        const all = await cloud.list().catch(() => []);
        return all.find((i) => i.id === id) ?? null;
      });
      return cloud.update(id, p);
    },
    updateStatus: async (id, s) => {
      try {
        await assertSameOrg(async () => {
          const all = await cloud.list().catch(() => []);
          return all.find((i) => i.id === id) ?? null;
        });
        return await cloud.updateStatus(id, s);
      } catch {
        return local.updateStatus(id, s);
      }
    },
    delete: async (id) => {
      try {
        await assertSameOrg(async () => {
          const all = await cloud.list().catch(() => []);
          return all.find((i) => i.id === id) ?? null;
        });
        return await cloud.delete(id);
      } catch {
        return local.delete(id);
      }
    },
    subscribe(cb) {
      try { return cloud.subscribe((l) => { writeLocal(l); cb(scoped(l)); }); } catch { return local.subscribe(cb); }
    },
  };
  return repo;
}

// M0: lọc theo org (doc chưa có orgId vẫn hiện trong lúc chuyển đổi).
function scoped(list: Invoice[]): Invoice[] {
  const orgId = identityGetOrgId();
  if (!orgId) return [];
  return list.filter((i) => i.orgId === undefined || i.orgId === orgId);
}

async function assertSameOrg(find: () => Promise<Invoice | null>): Promise<void> {
  const orgId = identityGetOrgId();
  const doc = await find();
  if (!doc || (doc.orgId !== undefined && doc.orgId !== orgId)) throw new PermissionError();
}

// Use-cases mỏng gọi từ presentation/services-facade.
export async function createMonthlyInvoices(month: string, picks: { studentId: string; studentName: string; classId: string; className: string; amount: number }[]): Promise<{ created: number; skipped: number }> {
  const r = getInvoiceRepo();
  let created = 0, skipped = 0;
  for (const p of picks) {
    try { await r.create({ ...p, month, monthKey: "", status: "pending" } as Omit<Invoice, "id">); created++; }
    catch { skipped++; }
  }
  return { created, skipped };
}

// F1-05: log mỗi lần in biên lai (để dành audit F3-04).
export async function logReceiptPrint(invoiceId: string, byUid: string): Promise<void> {
  const orgId = identityGetOrgId();
  if (!orgId) throw new PermissionError("Tài khoản chưa thuộc tổ chức nào. Liên hệ quản trị viên.");
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from("print_logs").insert({
    org_id: orgId,
    invoice_id: invoiceId,
    by_uid: byUid,
  });
  if (error) throw error;
}
export type { Invoice, InvoiceStatus, ProofStatus };
