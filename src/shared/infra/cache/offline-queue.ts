// Pending queue cho write offline (P3-05).
// - saveAttendance/createInvoice khi Supabase lỗi mạng → enqueue.
// - Online → flush tuần tự. Last-write-wins theo updatedAt.
// - Lưu localStorage để reload không mất. Sync đa tab qua multi-tab-sync.

import { notify } from "./multi-tab-sync";

export interface PendingOp {
  id: string;
  kind: "attendance" | "invoice-create" | "invoice-update";
  payload: Record<string, unknown>;
  createdAt: string;
}

const KEY = "may_guitar_pending_queue";

function read(): PendingOp[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as PendingOp[];
  } catch {
    return [];
  }
}

function write(ops: PendingOp[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(KEY, JSON.stringify(ops));
  window.dispatchEvent(new CustomEvent("may-guitar-pending", { detail: { count: ops.length } }));
  try {
    notify("pending-changed", { count: ops.length });
  } catch {}
}

export function enqueueAttendance(sheet: Record<string, unknown>): void {
  const ops = read().filter(
    (o) =>
      !(
        o.kind === "attendance" &&
        (o.payload as { classId?: string; date?: string }).classId ===
          (sheet as { classId?: string }).classId &&
        (o.payload as { date?: string }).date === (sheet as { date?: string }).date
      )
  );
  ops.push({
    id: `op-${Date.now()}`,
    kind: "attendance",
    payload: sheet,
    createdAt: new Date().toISOString(),
  });
  write(ops);
}

export function enqueueInvoiceCreate(invoice: Record<string, unknown>): void {
  const ops = read();
  ops.push({ id: `op-${Date.now()}`, kind: "invoice-create", payload: invoice, createdAt: new Date().toISOString() });
  write(ops);
}

export function getPendingCount(): number {
  return read().length;
}

export function getPendingOps(): PendingOp[] {
  return read();
}

export function clearPendingOps(ids: string[]): void {
  write(read().filter((o) => !ids.includes(o.id)));
}

export async function flushPendingQueue(): Promise<{ flushed: number; remaining: number }> {
  const ops = read();
  if (ops.length === 0) return { flushed: 0, remaining: 0 };
  const { getSupabaseClient } = await import("@/lib/supabase-client");
  const sb = getSupabaseClient();
  if (!sb) return { flushed: 0, remaining: ops.length };
  const done: string[] = [];
  for (const op of ops) {
    try {
      if (op.kind === "attendance") {
        const p = op.payload as { classId: string; date: string; orgId?: string; monthKey?: string; records?: unknown; updatedBy?: string };
        if (!p.orgId) break;
        const { error } = await sb.from("attendance_sheets").upsert({
          id: `${p.classId}_${p.date}`,
          org_id: p.orgId,
          class_id: p.classId,
          date: p.date,
          month_key: p.monthKey ?? p.date.slice(0, 7),
          records: p.records ?? [],
          updated_by: p.updatedBy ?? null,
          updated_at: new Date().toISOString(),
        }, { onConflict: "class_id,date" });
        if (error) throw error;
        done.push(op.id);
      } else if (op.kind === "invoice-create") {
        const p = op.payload as Record<string, unknown>;
        if (!p.orgId) break;
        const { error } = await sb.from("invoices").insert({
          org_id: p.orgId, student_id: p.studentId, student_name: p.studentName,
          class_id: p.classId, class_name: p.className, month: p.month, month_key: p.monthKey,
          amount: p.amount, discount: p.discount ?? null, payment_method: p.paymentMethod ?? null,
          status: p.status ?? "pending", created_by_uid: p.createdByUid ?? null,
        });
        if (error && error.code !== "23505") throw error;
        done.push(op.id);
      } else if (op.kind === "invoice-update") {
        const p = op.payload as { id: string; patch: Record<string, unknown> };
        const { error } = await sb.from("invoices").update(p.patch).eq("id", p.id);
        if (error) throw error;
        done.push(op.id);
      }
    } catch {
      // Dừng ở op lỗi mạng, giữ lại để thử sau.
      break;
    }
  }
  if (done.length) clearPendingOps(done);
  return { flushed: done.length, remaining: read().length };
}
