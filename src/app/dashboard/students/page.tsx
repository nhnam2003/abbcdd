"use client";

import { useEffect, useMemo, useState } from "react";
import { StudentService, Student } from "@/services/student.service";
import { Plus, Edit2, Trash2, User, Phone, Mail, GraduationCap, Calendar, Search, Ticket } from "lucide-react";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Modal from "@/components/ui/modal";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { CardSkeleton } from "@/components/ui/skeleton";
import EmptyState from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";

const initialFormData = {
  name: "",
  parentName: "",
  phoneNumber: "",
  guitarLevel: "Cơ bản (Đệm hát)" as Student["guitarLevel"],
  joinDate: new Date().toISOString().split("T")[0],
  email: "",
};

import type { SessionPackage } from "@/modules/packages/domain";
import { packageStatus, remainingSessions } from "@/modules/packages/domain";

function PkgRow({ pkg, onExtend }: { pkg: SessionPackage; onExtend: () => void }) {
  const st = packageStatus(pkg);
  const label = st === "active" ? "Đang dùng" : st === "depleted" ? "Hết buổi" : "Hết hạn";
  const cls = st === "active" ? "text-emerald-600" : "text-rose-500";
  return (
    <div className="flex items-center justify-between rounded-lg bg-neutral-50 px-3 py-2 text-xs dark:bg-neutral-950">
      <span>
        Gói {pkg.totalSessions} buổi · còn <span className={`font-bold ${cls}`}>{remainingSessions(pkg)}</span>
        <span className="text-neutral-400"> · hết hạn {pkg.expiryDate} · {label}</span>
      </span>
      {st !== "active" && (
        <Button variant="outline" size="sm" onClick={onExtend}>
          Gia hạn +3 tháng
        </Button>
      )}
    </div>
  );
}

export default function StudentsPage() {
  const toast = useToast();
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [formData, setFormData] = useState(initialFormData);

  useEffect(() => {
    async function loadStudents() {
      try {
        const data = await StudentService.getAllStudents();
        setStudents(data);
        await loadPackages(data);
      } catch {
        toast.error("Không tải được danh sách. Kiểm tra mạng rồi thử lại.");
      } finally {
        setLoading(false);
      }
    }
    loadStudents();
  }, [toast]);

  const handleOpenCreate = () => {
    setEditingStudent(null);
    setFormData(initialFormData);
    setShowModal(true);
  };

  const handleOpenEdit = (student: Student) => {
    setEditingStudent(student);
    setFormData({
      name: student.name,
      parentName: student.parentName,
      phoneNumber: student.phoneNumber,
      guitarLevel: student.guitarLevel,
      joinDate: student.joinDate,
      email: student.email || "",
    });
    setShowModal(true);
  };

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteCounts, setDeleteCounts] = useState<{ invoices: number; sheets: number } | null>(null);

  // F1-03: gói buổi
  const [pkgMap, setPkgMap] = useState<Record<string, { left: number; total: number; expiry: string }>>({});
  const [pkgStudent, setPkgStudent] = useState<Student | null>(null);
  const [pkgList, setPkgList] = useState<import("@/modules/packages/domain").SessionPackage[]>([]);
  const [pkgForm, setPkgForm] = useState({ sessions: 12, months: 3, price: 0 });
  const [selling, setSelling] = useState(false);

  async function loadPackages(list: Student[]) {
    try {
      const { getPackageRepo } = await import("@/modules/packages/container");
      const { packageStatus, remainingSessions } = await import("@/modules/packages/domain");
      const today = new Date().toISOString().split("T")[0];
      const all = await getPackageRepo().listAll().catch(() => []);
      const map: Record<string, { left: number; total: number; expiry: string }> = {};
      for (const s of list) {
        const actives = all
          .filter((p) => p.studentId === s.id && packageStatus(p, today) === "active")
          .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
        if (actives.length > 0) {
          map[s.id] = {
            left: remainingSessions(actives[0]),
            total: actives[0].totalSessions,
            expiry: actives[0].expiryDate,
          };
        }
      }
      setPkgMap(map);
    } catch {}
  }

  // P1-05: search/filter/paginate
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [levelFilter, setLevelFilter] = useState<"all" | Student["guitarLevel"]>("all");
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 20;

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(query.trim());
      setPage(1);
    }, 200);
    return () => clearTimeout(t);
  }, [query]);

  const norm = (s: string) =>
    s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  const filtered = useMemo(() => {
    const q = norm(debouncedQuery);
    const digits = debouncedQuery.replace(/[\s.\-]/g, "");
    return students.filter((s) => {
      if (levelFilter !== "all" && s.guitarLevel !== levelFilter) return false;
      if (!q) return true;
      if (digits && s.phoneNumber.replace(/[\s.\-]/g, "").includes(digits)) return true;
      return norm(s.name).includes(q);
    });
  }, [students, debouncedQuery, levelFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openPackages = async (s: Student) => {
    setPkgStudent(s);
    try {
      const { getPackageRepo } = await import("@/modules/packages/container");
      setPkgList(await getPackageRepo().listByStudent(s.id));
    } catch {
      setPkgList([]);
    }
  };

  const handleSell = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pkgStudent) return;
    setSelling(true);
    try {
      const { getPackageRepo } = await import("@/modules/packages/container");
      const { BillingService } = await import("@/services/billing.service");
      const today = new Date();
      const expiry = new Date(today);
      expiry.setMonth(expiry.getMonth() + pkgForm.months);
      const startDate = today.toISOString().split("T")[0];
      await getPackageRepo().create({
        studentId: pkgStudent.id,
        studentName: pkgStudent.name,
        totalSessions: pkgForm.sessions,
        price: Number(pkgForm.price),
        startDate,
        expiryDate: expiry.toISOString().split("T")[0],
      });
      // Thu 1 lần lúc bán (hóa đơn 1 lần, không sinh phí tháng).
      const month = `${today.getMonth() + 1}/${today.getFullYear()}`;
      await BillingService.createInvoice({
        studentId: pkgStudent.id,
        studentName: pkgStudent.name,
        classId: "",
        className: `Gói ${pkgForm.sessions} buổi`,
        month,
        amount: Number(pkgForm.price),
        status: "pending",
      }).catch(() => null);
      setPkgList(await getPackageRepo().listByStudent(pkgStudent.id));
      const data = await StudentService.getAllStudents();
      setStudents(data);
      await loadPackages(data);
      toast.success(`Đã bán gói ${pkgForm.sessions} buổi + tạo hóa đơn 1 lần.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không bán được gói.");
    } finally {
      setSelling(false);
    }
  };

  const handleExtend = async (pkgId: string, expiryDate: string) => {
    try {
      const { getPackageRepo } = await import("@/modules/packages/container");
      const base = expiryDate > new Date().toISOString().split("T")[0] ? new Date(expiryDate) : new Date();
      base.setMonth(base.getMonth() + 3);
      await getPackageRepo().update(pkgId, { expiryDate: base.toISOString().split("T")[0] });
      if (pkgStudent) setPkgList(await getPackageRepo().listByStudent(pkgStudent.id));
      toast.success("Đã gia hạn thêm 3 tháng.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không gia hạn được.");
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    setDeleteCounts(null);
    try {
      const [{ BillingService }, { getSheetRepo }] = await Promise.all([
        import("@/services/billing.service"),
        import("@/modules/attendance/container"),
      ]);
      const [invs, all] = await Promise.all([
        BillingService.getAllInvoices().catch(() => []),
        getSheetRepo().listAll().catch(() => []),
      ]);
      setDeleteCounts({
        invoices: invs.filter(i => i.studentId === id).length,
        sheets: all.filter(s => s.records.some(r => r.studentId === id)).length,
      });
    } catch {
      setDeleteCounts({ invoices: 0, sheets: 0 });
    }
  };

  const confirmDelete = async () => {
    if (!deletingId) return;
    setDeleting(true);
    try {
      await StudentService.deleteStudent(deletingId);
      setStudents((prev) => prev.filter((s) => s.id !== deletingId));
      setDeletingId(null);
      toast.success("Đã xóa học viên.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không xóa được học viên.");
    } finally {
      setDeleting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      if (editingStudent) {
        await StudentService.updateStudent(editingStudent.id, formData);
        setStudents(
          students.map((s) =>
            s.id === editingStudent.id ? { ...s, ...formData } : s
          )
        );
      } else {
        const created = await StudentService.createStudent(formData);
        setStudents([...students, created]);
      }
      setShowModal(false);
      toast.success(editingStudent ? "Đã lưu thay đổi." : "Đã thêm học viên.");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Không lưu được. Kiểm tra SĐT/email/học phí.");
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white">Danh sách Học viên</h2>
        </div>
        <CardSkeleton />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white">Danh sách Học viên</h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Xem và quản lý thông tin liên hệ, trình độ học tập của các học viên guitar.</p>
        </div>
        <Button size="lg" className="w-full sm:w-auto" onClick={handleOpenCreate}>
          <Plus className="h-4 w-4" />
          Thêm học viên
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_220px]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            placeholder="Tìm tên (không dấu) hoặc SĐT..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="block w-full rounded-xl border border-neutral-200 bg-white py-2.5 pl-10 pr-3.5 text-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 dark:border-neutral-800 dark:bg-neutral-900 dark:focus:border-neutral-100"
          />
        </div>
        <Select
          label=""
          value={levelFilter}
          onChange={(e) => { setLevelFilter(e.target.value as typeof levelFilter); setPage(1); }}
        >
          <option value="all">Tất cả trình độ</option>
          <option value="Cơ bản (Đệm hát)">Cơ bản (Đệm hát)</option>
          <option value="Cổ điển (Classic)">Cổ điển (Classic)</option>
          <option value="Nâng cao (Fingerstyle)">Nâng cao (Fingerstyle)</option>
        </Select>
      </div>
      <p className="text-xs text-neutral-400">Tìm thấy {filtered.length}/{students.length} học viên.</p>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {paged.length > 0 ? (
          paged.map((student) => (
            <Card key={student.id} className="p-6 transition-all hover:scale-[1.01]">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                    <GraduationCap className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-white">{student.name}</h3>
                    <span className="mt-1.5 inline-block rounded-full bg-neutral-100 px-2 py-0.5 text-[9px] font-bold text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">
                      {student.guitarLevel}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="icon" onClick={() => openPackages(student)} title="Gói buổi">
                    <Ticket className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => handleOpenEdit(student)} title="Chỉnh sửa">
                    <Edit2 className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="danger" size="icon" onClick={() => handleDelete(student.id)} title="Xóa">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              <div className="mt-6 space-y-2 border-t border-neutral-100 pt-4 text-xs font-semibold text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                <div className="flex items-center gap-2">
                  <User className="h-4 w-4 text-neutral-400" />
                  <span>Phụ huynh: {student.parentName}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-neutral-400" />
                  <span>SĐT: {student.phoneNumber}</span>
                </div>
                {student.email && (
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-neutral-400" />
                    <span className="truncate">{student.email}</span>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-neutral-400" />
                  <span>Ngày nhập học: {student.joinDate}</span>
                </div>
                {pkgMap[student.id] && (
                  <div className="flex items-center gap-2">
                    <Ticket className="h-4 w-4 text-neutral-400" />
                    <span>
                      Gói: còn {pkgMap[student.id].left}/{pkgMap[student.id].total} buổi (hết hạn {pkgMap[student.id].expiry})
                    </span>
                  </div>
                )}
              </div>
            </Card>
          ))
        ) : (
          <div className="col-span-full">
            <EmptyState message={students.length === 0 ? 'Chưa có học viên nào. Hãy bấm "Thêm học viên" để tạo tài khoản mới.' : "Không tìm thấy học viên nào phù hợp."} />
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 text-xs">
          <Button variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={safePage <= 1}>
            ← Trước
          </Button>
          <span className="font-semibold text-neutral-500">Trang {safePage}/{totalPages}</span>
          <Button variant="outline" size="sm" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={safePage >= totalPages}>
            Sau →
          </Button>
        </div>
      )}

      {showModal && (
        <Modal
          title={editingStudent ? "Chỉnh sửa hồ sơ học viên" : "Thêm học viên mới"}
          onClose={() => setShowModal(false)}
        >
          <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
            {formError && (
              <p className="rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-600">{formError}</p>
            )}
            <Input
              label="Họ và tên học viên"
              type="text"
              required
              placeholder="Lê Minh Đạt"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Họ tên Phụ huynh"
                type="text"
                required
                placeholder="Lê Văn Hùng"
                value={formData.parentName}
                onChange={(e) => setFormData({ ...formData, parentName: e.target.value })}
              />
              <Input
                label="Số điện thoại"
                type="tel"
                required
                placeholder="0901xxxxxx"
                value={formData.phoneNumber}
                onChange={(e) => setFormData({ ...formData, phoneNumber: e.target.value })}
              />
            </div>

            <Select
              label="Trình độ / Loại khóa học"
              value={formData.guitarLevel}
              onChange={(e) => setFormData({ ...formData, guitarLevel: e.target.value as Student["guitarLevel"] })}
            >
              <option value="Cơ bản (Đệm hát)">Cơ bản (Đệm hát)</option>
              <option value="Cổ điển (Classic)">Cổ điển (Classic)</option>
              <option value="Nâng cao (Fingerstyle)">Nâng cao (Fingerstyle)</option>
            </Select>

            <Input
              label="Địa chỉ Email học viên (nếu có)"
              type="email"
              placeholder="datguitar@gmail.com"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            />

            <Input
              label="Ngày nhập học"
              type="date"
              required
              value={formData.joinDate}
              onChange={(e) => setFormData({ ...formData, joinDate: e.target.value })}
            />

            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => setShowModal(false)}>
                Hủy bỏ
              </Button>
              <Button type="submit">Xác nhận lưu</Button>
            </div>
          </form>
        </Modal>
      )}
      <ConfirmDialog
        open={deletingId !== null}
        title="Xóa học viên?"
        message={deleteCounts
          ? `Học viên này có ${deleteCounts.invoices} hóa đơn + ${deleteCounts.sheets} buổi điểm danh liên quan. Xóa hết? Không thể hoàn tác.`
          : "Đang đếm dữ liệu liên quan..."}
        confirmLabel="Xóa học viên"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => { setDeletingId(null); setDeleteCounts(null); }}
      />
      {pkgStudent && (
        <Modal title={`Gói buổi — ${pkgStudent.name}`} onClose={() => setPkgStudent(null)}>
          <div className="mt-4 space-y-4">
            {pkgList.length > 0 ? (
              <div className="space-y-2">
                {pkgList.map((p) => (
                  <PkgRow key={p.id} pkg={p} onExtend={() => handleExtend(p.id, p.expiryDate)} />
                ))}
              </div>
            ) : (
              <p className="text-xs text-neutral-400">Chưa có gói nào (đang trả theo tháng).</p>
            )}
            <form className="grid grid-cols-3 gap-3 border-t border-neutral-100 pt-4 dark:border-neutral-800" onSubmit={handleSell}>
              <Select label="Số buổi" value={String(pkgForm.sessions)} onChange={(e) => setPkgForm({ ...pkgForm, sessions: Number(e.target.value) })}>
                <option value="12">12 buổi</option>
                <option value="24">24 buổi</option>
                <option value="48">48 buổi</option>
              </Select>
              <Select label="Hạn dùng" value={String(pkgForm.months)} onChange={(e) => setPkgForm({ ...pkgForm, months: Number(e.target.value) })}>
                <option value="3">3 tháng</option>
                <option value="6">6 tháng</option>
                <option value="12">12 tháng</option>
              </Select>
              <Input label="Giá gói (VND)" type="number" required value={pkgForm.price} onChange={(e) => setPkgForm({ ...pkgForm, price: Number(e.target.value) })} />
              <div className="col-span-3 flex justify-end">
                <Button type="submit" disabled={selling}>
                  {selling ? "Đang bán..." : "Bán gói + tạo hóa đơn"}
                </Button>
              </div>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
}