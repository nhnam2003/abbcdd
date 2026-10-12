"use client";

import { useEffect, useMemo, useState } from "react";
import ProtectedRoute from "@/components/protected-route";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import Select from "@/components/ui/select";
import Loading from "@/components/ui/loading";
import EmptyState from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { Download } from "lucide-react";
import { BillingService, type Invoice } from "@/services/billing.service";
import { ClassService, type GuitarClass } from "@/services/class.service";
import { aggregateRevenue, withClassNames } from "@/modules/billing/reports";

function ReportsInner() {
  const toast = useToast();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [classes, setClasses] = useState<GuitarClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [teacherFilter, setTeacherFilter] = useState("all");

  useEffect(() => {
    (async () => {
      try {
        const [invs, clss] = await Promise.all([
          BillingService.getAllInvoices(),
          ClassService.getAllClasses().catch(() => [] as GuitarClass[]),
        ]);
        setInvoices(invs);
        setClasses(clss);
      } catch {
        toast.error("Không tải được dữ liệu báo cáo.");
      } finally {
        setLoading(false);
      }
    })();
  }, [toast]);

  const teacherOf = (classId: string) =>
    classes.find((c) => c.id === classId)?.teacherName ?? "Chưa xếp GV";

  const report = useMemo(() => {
    const filtered =
      teacherFilter === "all" ? invoices : invoices.filter((i) => teacherOf(i.classId) === teacherFilter);
    return withClassNames(
      aggregateRevenue(filtered, teacherOf),
      (classId) => classes.find((c) => c.id === classId)?.name ?? classId
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoices, classes, teacherFilter]);

  const teachers = useMemo(
    () => [...new Set(classes.map((c) => c.teacherName))],
    [classes]
  );

  const fmt = (n: number) =>
    new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(n);

  const maxMonth = Math.max(1, ...report.months.map((m) => m.paid + m.pending));

  const exportCsv = () => {
    const rows: string[][] = [
      ["Tháng", "Đã thu", "Chưa thu"],
      ...report.months.map((m) => [m.monthKey, String(m.paid), String(m.pending)]),
      [],
      ["Nhóm", "Tên", "Đã thu", "Chưa thu", "% thu"],
      ...report.byTeacher.map((t) => ["GV", t.name, String(t.paid), String(t.pending), String(t.rate)]),
      ...report.byClass.map((c) => ["Lớp", c.name, String(c.paid), String(c.pending), String(c.rate)]),
      [],
      ["Top nợ", "Học viên", "Còn nợ"],
      ...report.topDebtors.map((d) => ["", d.studentName, String(d.pending)]),
    ];
    const csv = "﻿" + rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `doanh-thu-${new Date().toISOString().slice(0, 7)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  if (loading) return <Loading />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-lg font-bold">Báo cáo doanh thu</h2>
          <p className="text-xs text-neutral-500">
            Đã thu {fmt(report.totalPaid)} · Chưa thu {fmt(report.totalPending)} · {report.rate}% thu
          </p>
        </div>
        <div className="flex gap-3">
          <div className="w-48">
            <Select label="" value={teacherFilter} onChange={(e) => setTeacherFilter(e.target.value)}>
              <option value="all">Mọi giáo viên</option>
              {teachers.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </Select>
          </div>
          <Button variant="outline" onClick={exportCsv}>
            <Download className="h-4 w-4" />
            Xuất CSV
          </Button>
        </div>
      </div>

      <Card className="p-5">
        <p className="mb-4 text-[10px] font-bold uppercase tracking-wider text-neutral-400">12 tháng gần nhất</p>
        <div className="flex h-40 items-end gap-1.5">
          {report.months.map((m) => {
            const total = m.paid + m.pending;
            const h = total > 0 ? Math.max(4, Math.round((total / maxMonth) * 140)) : 4;
            const paidH = total > 0 ? Math.round((m.paid / total) * h) : 0;
            return (
              <div key={m.monthKey} className="flex flex-1 flex-col items-center gap-1" title={`${m.monthKey}: đã thu ${fmt(m.paid)}, nợ ${fmt(m.pending)}`}>
                <div className="flex w-full flex-col justify-end rounded-t bg-rose-100 dark:bg-rose-950/40" style={{ height: h }}>
                  <div className="rounded-t bg-emerald-500" style={{ height: paidH }} />
                </div>
                <span className="text-[9px] text-neutral-400">{m.monthKey.slice(5)}</span>
              </div>
            );
          })}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <p className="mb-3 text-[10px] font-bold uppercase tracking-wider text-neutral-400">Theo giáo viên</p>
          {report.byTeacher.length > 0 ? (
            <div className="space-y-2 text-xs">
              {report.byTeacher.map((t) => (
                <div key={t.name} className="flex items-center justify-between rounded-lg bg-neutral-50 px-3 py-2 dark:bg-neutral-950">
                  <span className="font-semibold">{t.name}</span>
                  <span>{fmt(t.paid)} <span className="text-neutral-400">· nợ {fmt(t.pending)} · {t.rate}%</span></span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState message="Chưa có số liệu." />
          )}
        </Card>
        <Card className="p-5">
          <p className="mb-3 text-[10px] font-bold uppercase tracking-wider text-neutral-400">Theo lớp</p>
          {report.byClass.length > 0 ? (
            <div className="space-y-2 text-xs">
              {report.byClass.map((c) => (
                <div key={c.name} className="flex items-center justify-between rounded-lg bg-neutral-50 px-3 py-2 dark:bg-neutral-950">
                  <span className="font-semibold">{c.name}</span>
                  <span>{fmt(c.paid)} <span className="text-neutral-400">· nợ {fmt(c.pending)} · {c.rate}%</span></span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState message="Chưa có số liệu." />
          )}
        </Card>
      </div>

      <Card className="p-5">
        <p className="mb-3 text-[10px] font-bold uppercase tracking-wider text-neutral-400">Top nợ</p>
        {report.topDebtors.length > 0 ? (
          <div className="space-y-2 text-xs">
            {report.topDebtors.map((d) => (
              <div key={d.studentName} className="flex items-center justify-between rounded-lg bg-neutral-50 px-3 py-2 dark:bg-neutral-950">
                <span className="font-semibold">{d.studentName}</span>
                <span className="font-bold text-rose-500">{fmt(d.pending)}</span>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState message="Không còn nợ." />
        )}
      </Card>
    </div>
  );
}

export default function ReportsPage() {
  return (
    <ProtectedRoute allowedRoles={["owner", "admin"]}>
      <ReportsInner />
    </ProtectedRoute>
  );
}
