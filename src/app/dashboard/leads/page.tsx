// Pipeline tư vấn lead từ landing (F2-04): Mới → Đã liên hệ → Học thử → Chốt/Không chốt.
// Realtime (onSnapshot) nên lead mới hiện < 5s. 1 click chốt → tạo HV + xếp lớp thử.
"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/auth-context";
import { useToast } from "@/components/ui/toast";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Modal from "@/components/ui/modal";
import Badge from "@/components/ui/badge";
import EmptyState from "@/components/ui/empty-state";
import DatePicker from "@/components/ui/date-picker";
import { CardSkeleton } from "@/components/ui/skeleton";
import { Table, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { Search, UserPlus, Phone, CalendarDays, TrendingUp } from "lucide-react";
import { getLeadRepo } from "@/modules/leads/container";
import {
  assertTransition,
  conversionStats,
  LEAD_STATUS_LABELS,
  monthKeyFromDate,
  statusBadgeVariant,
  type Lead,
  type LeadStatus,
} from "@/modules/leads/domain";
import { ClassService, type GuitarClass } from "@/services/class.service";
import { GUITAR_LEVELS, type GuitarLevel } from "@/modules/enrollment/domain";
import { apiFetch } from "@/lib/api-client";

const STATUS_FILTERS: Array<{ value: "all" | LeadStatus; label: string }> = [
  { value: "all", label: "Tất cả" },
  { value: "new", label: "Mới" },
  { value: "contacted", label: "Đã liên hệ" },
  { value: "trial", label: "Học thử" },
  { value: "won", label: "Đã chốt" },
  { value: "lost", label: "Không chốt" },
];

interface StaffOption {
  uid: string;
  displayName: string | null;
  role: string | null;
}

export default function LeadsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [classes, setClasses] = useState<GuitarClass[]>([]);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"all" | LeadStatus>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Form trong modal chi tiết.
  const [form, setForm] = useState<{ status: LeadStatus; consultantUid: string; trialDate: string; note: string }>({
    status: "new",
    consultantUid: "",
    trialDate: "",
    note: "",
  });
  // Form chốt → HV.
  const [showConvert, setShowConvert] = useState(false);
  const [convert, setConvert] = useState({ parentName: "", name: "", phoneNumber: "", guitarLevel: "", joinDate: "", classId: "" });
  const [converting, setConverting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.orgId) return;
    let unsub = () => {};
    let cancelled = false;
    void (async () => {
      try {
        unsub = getLeadRepo().subscribe((list) => {
          setLeads(list);
          setLoading(false);
        });
        if (cancelled) unsub();
      } catch {
        if (!cancelled) {
          setLoading(false);
          toast.error("Không tải được pipeline lead.");
        }
      }
    })();
    void (async () => {
      try {
        const [cls, mem] = await Promise.all([
          ClassService.getAllClasses().catch(() => [] as GuitarClass[]),
          apiFetch("/api/members").catch(() => ({ members: [] })),
        ]);
        setClasses(cls.filter((c) => c.active));
        const members = (mem as { members?: StaffOption[] }).members ?? [];
        setStaff(members.filter((m) => ["owner", "admin", "teacher"].includes(m.role ?? "")));
      } catch {}
    })();
    return () => {
      cancelled = true;
      unsub();
    };
  }, [user, toast]);

  const selected = useMemo(() => leads.find((l) => l.id === selectedId) ?? null, [leads, selectedId]);
  const monthKey = monthKeyFromDate(new Date().toISOString());
  const stats = useMemo(() => conversionStats(leads, monthKey), [leads, monthKey]);
  const openCount = useMemo(() => leads.filter((l) => l.status === "new" || l.status === "contacted" || l.status === "trial").length, [leads]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const digits = query.replace(/[\s.\-]/g, "");
    return leads.filter((l) => {
      if (statusFilter !== "all" && l.status !== statusFilter) return false;
      if (!q) return true;
      if (digits && l.phone.replace(/[\s.\-]/g, "").includes(digits)) return true;
      return l.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(q);
    });
  }, [leads, statusFilter, query]);

  const openDetail = (lead: Lead) => {
    setSelectedId(lead.id);
    setForm({
      status: lead.status,
      consultantUid: lead.consultantUid ?? "",
      trialDate: lead.trialDate ?? "",
      note: lead.note ?? "",
    });
    setShowConvert(false);
    setFormError(null);
    setConvert({
      parentName: "",
      name: lead.name,
      phoneNumber: lead.phone,
      guitarLevel: "",
      joinDate: new Date().toISOString().slice(0, 10),
      classId: "",
    });
  };

  const handleSavePipeline = async () => {
    if (!selected) return;
    setSaving(true);
    setFormError(null);
    try {
      assertTransition(selected.status, form.status);
      const member = staff.find((s) => s.uid === form.consultantUid);
      await getLeadRepo().update(selected.id, {
        status: form.status,
        consultantUid: form.consultantUid || undefined,
        consultantName: member?.displayName ?? undefined,
        trialDate: form.trialDate || undefined,
        note: form.note.trim() || undefined,
      });
      toast.success("Đã cập nhật pipeline.");
      setSelectedId(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Không lưu được.");
    } finally {
      setSaving(false);
    }
  };

  const handleConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setConverting(true);
    setFormError(null);
    try {
      const res = (await apiFetch("/api/leads/convert", {
        method: "POST",
        body: JSON.stringify({
          leadId: selected.id,
          name: convert.name,
          parentName: convert.parentName,
          phoneNumber: convert.phoneNumber,
          guitarLevel: convert.guitarLevel || undefined,
          joinDate: convert.joinDate || undefined,
          classId: convert.classId || undefined,
        }),
      })) as { studentId?: string };
      toast.success(
        res.studentId
          ? `Đã tạo học viên và xếp lớp${convert.classId ? "" : " (chưa xếp lớp)"}. Lead sang "Đã chốt".`
          : "Lead đã chuyển thành học viên."
      );
      setSelectedId(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Không chuyển được lead.");
    } finally {
      setConverting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <h2 className="text-lg font-bold text-neutral-900 dark:text-white">Pipeline Đăng ký học thử</h2>
        <CardSkeleton />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white">Pipeline Đăng ký học thử</h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Lead từ form landing. Ai cũng gửi được, chỉ quản lý trong trung tâm thấy và chốt.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Lead tháng {monthKey.slice(5)}/{monthKey.slice(0, 4)}</p>
          <p className="mt-1 text-2xl font-extrabold text-neutral-900 dark:text-white">{stats.total}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Đang chờ xử lý</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-600 dark:text-amber-400">{openCount}</p>
        </Card>
        <Card className="p-4">
          <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400">
            <TrendingUp className="h-3 w-3" /> Tỷ lệ lead → HV
          </p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
            {stats.rate}% <span className="text-xs font-semibold text-neutral-400">({stats.won}/{stats.total})</span>
          </p>
        </Card>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            placeholder="Tìm tên hoặc SĐT..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="block w-full rounded-xl border border-neutral-200 bg-white py-2.5 pl-10 pr-3.5 text-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 dark:border-neutral-800 dark:bg-neutral-900"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setStatusFilter(f.value)}
              className={`rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                statusFilter === f.value
                  ? "bg-brand text-white"
                  : "bg-neutral-100 text-neutral-500 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-400"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState message="Chưa có lead nào. Đăng ký từ landing sẽ hiện ở đây trong vài giây." />
      ) : (
        <Table>
          <TableHead
            columns={[
              { label: "Tên" },
              { label: "SĐT" },
              { label: "Khóa" },
              { label: "Trạng thái" },
              { label: "Tư vấn" },
              { label: "Lịch thử" },
              { label: "Tạo" },
              { label: "", align: "right" },
            ]}
          />
          <tbody>
            {filtered.map((l) => (
              <TableRow key={l.id}>
                <TableCell className="font-semibold text-neutral-900 dark:text-white">{l.name}</TableCell>
                <TableCell>
                  <span className="inline-flex items-center gap-1 text-neutral-600 dark:text-neutral-300">
                    <Phone className="h-3 w-3 text-neutral-400" /> {l.phone}
                  </span>
                </TableCell>
                <TableCell className="text-neutral-500">{l.course}</TableCell>
                <TableCell>
                  <Badge variant={statusBadgeVariant(l.status)}>{LEAD_STATUS_LABELS[l.status]}</Badge>
                </TableCell>
                <TableCell className="text-neutral-500">{l.consultantName || "—"}</TableCell>
                <TableCell className="text-neutral-500">
                  {l.trialDate ? (
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="h-3 w-3 text-neutral-400" /> {l.trialDate}
                    </span>
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell className="text-neutral-400">{l.createdMonth ? `${l.createdAt.slice(8, 10)}/${l.createdAt.slice(5, 7)}` : ""}</TableCell>
                <TableCell className="text-right">
                  <Button variant="outline" size="sm" onClick={() => openDetail(l)}>
                    Xử lý
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </tbody>
        </Table>
      )}

      {selected && (
        <Modal title={`Lead: ${selected.name}`} onClose={() => setSelectedId(null)} wide>
          <div className="mt-4 space-y-4">
            {formError && (
              <p className="rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-600 dark:border-red-950 dark:bg-red-950/20 dark:text-red-400">
                {formError}
              </p>
            )}

            <div className="rounded-xl bg-neutral-50 p-4 text-xs text-neutral-600 dark:bg-neutral-950/40 dark:text-neutral-300">
              <p>
                <span className="font-semibold">SĐT:</span> {selected.phone} · <span className="font-semibold">Khóa:</span> {selected.course}
              </p>
              {selected.note && <p className="mt-1">{selected.note}</p>}
              <p className="mt-1 text-neutral-400">Tạo {selected.createdAt.slice(0, 10)} · {LEAD_STATUS_LABELS[selected.status]}</p>
            </div>

            {!showConvert ? (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Select label="Trạng thái" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as LeadStatus })}>
                    {(Object.keys(LEAD_STATUS_LABELS) as LeadStatus[]).map((s) => (
                      <option key={s} value={s}>
                        {LEAD_STATUS_LABELS[s]}
                      </option>
                    ))}
                  </Select>
                  <Select label="Tư vấn viên" value={form.consultantUid} onChange={(e) => setForm({ ...form, consultantUid: e.target.value })}>
                    <option value="">— Chưa gán —</option>
                    {staff.map((s) => (
                      <option key={s.uid} value={s.uid}>
                        {s.displayName || s.uid} ({s.role})
                      </option>
                    ))}
                  </Select>
                  <DatePicker label="Lịch học thử" value={form.trialDate} onChange={(v) => setForm({ ...form, trialDate: v })} />
                  <Input label="Ghi chú" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Kết quả gọi, nhu cầu..." />
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                  {selected.status !== "won" && selected.status !== "lost" && (
                    <Button variant="emerald" onClick={() => setShowConvert(true)}>
                      <UserPlus className="h-4 w-4" />
                      Chốt → Tạo học viên
                    </Button>
                  )}
                  <Button onClick={handleSavePipeline} disabled={saving}>
                    {saving ? "Đang lưu..." : "Lưu pipeline"}
                  </Button>
                </div>
              </>
            ) : (
              <form onSubmit={handleConvert} className="space-y-4">
                <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Tạo hồ sơ học viên từ lead và xếp lớp (nếu chọn). SĐT được giữ nguyên.
                </p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Input label="Tên học viên" required value={convert.name} onChange={(e) => setConvert({ ...convert, name: e.target.value })} />
                  <Input label="Tên phụ huynh / người liên hệ *" required value={convert.parentName} onChange={(e) => setConvert({ ...convert, parentName: e.target.value })} placeholder="Nguyễn Văn B" />
                  <Input label="Số điện thoại" required value={convert.phoneNumber} onChange={(e) => setConvert({ ...convert, phoneNumber: e.target.value })} />
                  <Select label="Trình độ" value={convert.guitarLevel} onChange={(e) => setConvert({ ...convert, guitarLevel: e.target.value })}>
                    <option value="">— Theo khóa quan tâm —</option>
                    {GUITAR_LEVELS.map((lv: GuitarLevel) => (
                      <option key={lv} value={lv}>
                        {lv}
                      </option>
                    ))}
                  </Select>
                  <DatePicker label="Ngày nhập học" value={convert.joinDate} onChange={(v) => setConvert({ ...convert, joinDate: v })} />
                  <Select label="Xếp lớp (tùy chọn)" value={convert.classId} onChange={(e) => setConvert({ ...convert, classId: e.target.value })}>
                    <option value="">— Chưa xếp lớp —</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.schedule.dayOfWeek} · {c.schedule.time}) · {c.studentIds.length}/{c.maxStudents ?? 12}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                  <Button type="button" variant="outline" onClick={() => setShowConvert(false)}>
                    Quay lại
                  </Button>
                  <Button type="submit" variant="emerald" disabled={converting}>
                    {converting ? "Đang chuyển..." : "Xác nhận chuyển thành học viên"}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
