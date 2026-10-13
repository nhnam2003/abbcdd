"use client";

import { useEffect, useState } from "react";
import ProtectedRoute from "@/components/protected-route";
import { useAuth } from "@/context/auth-context";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import DatePicker from "@/components/ui/date-picker";
import Input from "@/components/ui/input";
import Modal from "@/components/ui/modal";
import Loading from "@/components/ui/loading";
import EmptyState from "@/components/ui/empty-state";
import Badge from "@/components/ui/badge";
import { Table, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import {
  getAdvanceRepo,
  computeMonthPayroll,
  savePayrollBonus,
  approvePayroll,
  payPayroll,
  unlockPayroll,
  type PayrollRow,
  type Advance,
} from "@/modules/payroll/container";

function PayrollInner() {
  const toast = useToast();
  const { user } = useAuth();
  const [monthKey, setMonthKey] = useState(() => new Date().toISOString().slice(0, 7));
  const [rows, setRows] = useState<PayrollRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [bonusEdits, setBonusEdits] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);

  const [advTeacher, setAdvTeacher] = useState<PayrollRow | null>(null);
  const [advances, setAdvances] = useState<Advance[]>([]);
  const [advForm, setAdvForm] = useState({ amount: 0, date: new Date().toISOString().split("T")[0], note: "" });

  const load = async (mk: string) => {
    setLoading(true);
    try {
      const data = await computeMonthPayroll(mk);
      setRows(data);
      setBonusEdits(Object.fromEntries(data.map((r) => [r.teacherId, r.bonus])));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không tải được bảng lương.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await computeMonthPayroll(monthKey);
        if (cancelled) return;
        setRows(data);
        setBonusEdits(Object.fromEntries(data.map((r) => [r.teacherId, r.bonus])));
      } catch (err) {
        if (!cancelled) toast.error(err instanceof Error ? err.message : "Không tải được bảng lương.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthKey]);

  const mutate = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      await load(monthKey);
      toast.success(ok);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Thao tác thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const openAdvances = async (row: PayrollRow) => {
    setAdvTeacher(row);
    try {
      setAdvances(await getAdvanceRepo().listByTeacher(row.teacherId));
    } catch {
      setAdvances([]);
    }
  };

  const handleAddAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!advTeacher) return;
    try {
      await getAdvanceRepo().create({
        teacherId: advTeacher.teacherId,
        teacherName: advTeacher.teacherName,
        amount: Number(advForm.amount),
        date: advForm.date,
        note: advForm.note,
      });
      setAdvForm({ amount: 0, date: new Date().toISOString().split("T")[0], note: "" });
      setAdvances(await getAdvanceRepo().listByTeacher(advTeacher.teacherId));
      await load(monthKey);
      toast.success("Đã ghi ứng lương.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không ghi được ứng lương.");
    }
  };

  const fmt = (n: number) =>
    new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(n);

  const statusBadge = (s: PayrollRow["status"]) =>
    s === "paid" ? <Badge variant="emerald">Đã chi</Badge> : s === "approved" ? <Badge variant="rose">Đã duyệt</Badge> : <Badge variant="neutral">Nháp</Badge>;

  if (loading) return <Loading />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-lg font-bold">Lương giáo viên</h2>
          <p className="text-xs text-neutral-500">Chấm công từ buổi điểm danh thực tế. Buổi thiếu lịch không tính lương khống.</p>
        </div>
        <div className="w-full sm:w-48">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">Tháng</label>
          <input
            type="month"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
            className="mt-1 block w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs focus:border-brand focus:outline-none dark:border-neutral-800 dark:bg-neutral-950"
          />
        </div>
      </div>

      {rows.length > 0 ? (
        <Table>
          <TableHead
            columns={[
              { label: "Giáo viên" },
              { label: "Buổi dạy", align: "center" },
              { label: "Thiếu", align: "center" },
              { label: "Lương CB", align: "right" },
              { label: "Thưởng", align: "right" },
              { label: "Tạm ứng", align: "right" },
              { label: "Tổng", align: "right" },
              { label: "Trạng thái", align: "center" },
              { label: "Hành động", align: "center" },
            ]}
          />
          <tbody>
            {rows.map((r) => (
              <TableRow key={r.teacherId}>
                <TableCell className="font-bold">
                  {r.teacherName}
                  <span className="block text-[10px] font-normal text-neutral-400">
                    {fmt(r.hourlyRate)}/giờ · {r.sessions} buổi
                  </span>
                </TableCell>
                <TableCell className="text-center">{r.sessions}/{r.expectedSessions}</TableCell>
                <TableCell className={`text-center ${r.missingSessions > 0 ? "font-bold text-amber-600" : ""}`}>
                  {r.missingSessions > 0 ? r.missingSessions : "—"}
                </TableCell>
                <TableCell className="text-right">{fmt(r.basePay)}</TableCell>
                <TableCell className="text-right">
                  {r.status === "draft" ? (
                    <div className="flex items-center justify-end gap-1">
                      <input
                        type="number"
                        min={0}
                        className="w-24 rounded-lg border border-neutral-200 px-2 py-1 text-right text-xs dark:border-neutral-800 dark:bg-neutral-950"
                        value={bonusEdits[r.teacherId] ?? 0}
                        onChange={(e) => setBonusEdits((p) => ({ ...p, [r.teacherId]: Number(e.target.value) }))}
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => mutate(() => savePayrollBonus(r.teacherId, monthKey, bonusEdits[r.teacherId] ?? 0), "Đã lưu thưởng.")}
                      >
                        Lưu
                      </Button>
                    </div>
                  ) : (
                    fmt(r.bonus)
                  )}
                </TableCell>
                <TableCell className="text-right">{fmt(r.advances)}</TableCell>
                <TableCell className="text-right font-bold">{fmt(r.total)}</TableCell>
                <TableCell className="text-center">{statusBadge(r.status)}</TableCell>
                <TableCell className="text-center">
                  <div className="flex items-center justify-center gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => openAdvances(r)}>
                      Ứng
                    </Button>
                    {r.status === "draft" && (
                      <Button size="sm" onClick={() => mutate(() => approvePayroll(r.teacherId, monthKey, user?.uid ?? ""), "Đã duyệt.")} disabled={busy}>
                        Duyệt
                      </Button>
                    )}
                    {r.status === "approved" && (
                      <Button size="sm" variant="emerald" onClick={() => mutate(() => payPayroll(r.teacherId, monthKey), "Đã chi lương.")} disabled={busy}>
                        Chi trả
                      </Button>
                    )}
                    {r.status !== "draft" && (
                      <Button size="sm" variant="ghost" onClick={() => mutate(() => unlockPayroll(r.teacherId, monthKey), "Đã mở khóa về nháp.")} disabled={busy}>
                        Mở khóa
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </tbody>
        </Table>
      ) : (
        <Card><EmptyState message="Chưa có giáo viên đang hợp tác." /></Card>
      )}

      {advTeacher && (
        <Modal title={`Ứng lương — ${advTeacher.teacherName}`} onClose={() => setAdvTeacher(null)}>
          <div className="mt-4 space-y-4">
            {advances.length > 0 ? (
              <div className="space-y-1.5">
                {advances.map((a) => (
                  <div key={a.id} className="flex items-center justify-between rounded-lg bg-neutral-50 px-3 py-2 text-xs dark:bg-neutral-950">
                    <span>{a.date} · {fmt(a.amount)} {a.note ? `· ${a.note}` : ""}</span>
                    <span className={a.deducted ? "text-neutral-400" : "font-semibold text-amber-600"}>
                      {a.deducted ? `Đã trừ (${a.deductedIn})` : "Chưa trừ"}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-neutral-400">Chưa có khoản ứng nào.</p>
            )}
            <form className="grid grid-cols-2 gap-3" onSubmit={handleAddAdvance}>
              <Input label="Số tiền" type="number" required value={advForm.amount} onChange={(e) => setAdvForm({ ...advForm, amount: Number(e.target.value) })} />
              <DatePicker label="Ngày" value={advForm.date} onChange={(v) => setAdvForm({ ...advForm, date: v })} required />
              <div className="col-span-2">
                <Input label="Ghi chú" value={advForm.note} onChange={(e) => setAdvForm({ ...advForm, note: e.target.value })} />
              </div>
              <div className="col-span-2 flex justify-end">
                <Button type="submit">Ghi ứng lương</Button>
              </div>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default function PayrollPage() {
  return (
    <ProtectedRoute allowedRoles={["owner", "admin"]}>
      <PayrollInner />
    </ProtectedRoute>
  );
}
