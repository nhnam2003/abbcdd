"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/context/auth-context";
import { BillingService, Invoice } from "@/services/billing.service";
import { StudentService, Student } from "@/services/student.service";
import { ClassService, GuitarClass } from "@/services/class.service";
import { Plus, RefreshCw, Edit2, Trash2, Printer } from "lucide-react";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Modal from "@/components/ui/modal";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import ReceiptModal from "@/components/ui/receipt-modal";
import { TableSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import EmptyState from "@/components/ui/empty-state";
import Badge from "@/components/ui/badge";
import { Table, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { apiFetch } from "@/lib/api-client";

export default function BillingPage() {
  const { user, org } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === "admin" || user?.role === "owner";
  // F2-02: GV tạo bill + duyệt biên lai các lớp mình dạy.
  const isTeacher = user?.role === "teacher";
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<GuitarClass[]>([]);

  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [receiptInvoice, setReceiptInvoice] = useState<Invoice | null>(null);
  const [deletingInvoice, setDeletingInvoice] = useState<Invoice | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // P1-02: tạo phí hàng loạt theo tháng
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [batchMonth, setBatchMonth] = useState(
    `${new Date().getMonth() + 1}/${new Date().getFullYear()}`
  );
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchResult, setBatchResult] = useState<{ created: number; skipped: number } | null>(null);

  const batchPreview = (() => {
    const key = toMonthKey(batchMonth);
    if (!key.match(/^\d{4}-\d{2}$/)) return null;
    let create = 0;
    let skip = 0;
    for (const cls of classes) {
      if (!cls.active) continue;
      for (const sid of cls.studentIds) {
        const exists = invoices.some(
          (inv) => inv.studentId === sid && inv.classId === cls.id && inv.monthKey === key
        );
        if (exists) skip++;
        else create++;
      }
    }
    return { create, skip };
  })();

  const handleBatchCreate = async () => {
    if (!batchPreview) return;
    setBatchRunning(true);
    try {
      const { hasActivePackage } = await import("@/modules/packages/container");
      const { isOnHold } = await import("@/modules/enrollments/container");
      const today = new Date().toISOString().split("T")[0];
      const batchKey = toMonthKey(batchMonth);
      let packagedSkipped = 0;
      let heldSkipped = 0;
      const picks: { studentId: string; studentName: string; classId: string; className: string; amount: number }[] = [];
      for (const cls of classes) {
        if (!cls.active) continue;
        for (const sid of cls.studentIds) {
          // F1-03: HV đang dùng gói buổi thì không sinh phí tháng.
          if (await hasActivePackage(sid, cls.id, today).catch(() => false)) {
            packagedSkipped++;
            continue;
          }
          // F1-04: HV bảo lưu tháng này ở lớp này thì không sinh phí.
          if (await isOnHold(sid, cls.id, batchKey).catch(() => false)) {
            heldSkipped++;
            continue;
          }
          const st = students.find((s) => s.id === sid);
          picks.push({
            studentId: sid,
            studentName: st?.name || "Học viên",
            classId: cls.id,
            className: cls.name,
            amount: cls.tuitionRate,
          });
        }
      }
      const result = await BillingService.createMonthlyInvoices(batchMonth, picks);
      setBatchResult(result);
      setInvoices(await BillingService.getAllInvoices());
      toast.success(
        `Đã tạo ${result.created} hóa đơn (bỏ qua ${result.skipped} trùng${packagedSkipped > 0 ? ` + ${packagedSkipped} gói buổi` : ""}${heldSkipped > 0 ? ` + ${heldSkipped} bảo lưu` : ""}).`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không tạo được phí tháng.");
    } finally {
      setBatchRunning(false);
    }
  };

  const [filterStatus, setFilterStatus] = useState<"all" | "paid" | "pending">("all");

  const [formData, setFormData] = useState({
    studentId: "",
    classId: "",
    month: `${new Date().getMonth() + 1}/${new Date().getFullYear()}`,
    amount: 800000,
    status: "pending" as "paid" | "pending",
  });

  useEffect(() => {
    async function loadData() {
      try {
        const [invoicesData, studentsData, classesData] = await Promise.all([
          BillingService.getAllInvoices(),
          StudentService.getAllStudents(),
          ClassService.getAllClasses(),
        ]);
        // GV chỉ thấy bill các lớp mình dạy.
        const myClasses = isTeacher && user ? classesData.filter((c) => c.teacherId === user.uid) : classesData;
        const myClassIds = new Set(myClasses.map((c) => c.id));
        const myStudentIds = new Set(myClasses.flatMap((c) => c.studentIds));
        const visibleStudents = isTeacher ? studentsData.filter((s) => myStudentIds.has(s.id)) : studentsData;
        setInvoices(isTeacher ? invoicesData.filter((v) => myClassIds.has(v.classId)) : invoicesData);
        setStudents(visibleStudents);
        setClasses(myClasses);
        if (visibleStudents.length > 0) {
          setFormData(prev => ({ ...prev, studentId: visibleStudents[0].id }));
        }
        if (myClasses.length > 0) {
          setFormData(prev => ({
            ...prev,
            classId: myClasses[0].id,
            amount: myClasses[0].tuitionRate,
          }));
        }
      } catch (err) {
        console.error(err);
        toast.error("Không tải được dữ liệu. Kiểm tra mạng rồi thử lại.");
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [toast, isTeacher, user]);

  const handleToggleStatus = async (invoiceId: string, currentStatus: "paid" | "pending") => {
    const newStatus = currentStatus === "paid" ? "pending" : "paid";
    try {
      await BillingService.updateInvoiceStatus(invoiceId, newStatus);
      setInvoices(prev =>
        prev.map(inv =>
          inv.id === invoiceId
            ? { ...inv, status: newStatus, paidAt: newStatus === "paid" ? new Date().toISOString() : undefined }
          : inv
          )
        );
        toast.success(newStatus === "paid" ? "Đã ghi nhận thanh toán." : "Đã chuyển sang chưa đóng.");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Không đổi được trạng thái.");
      }
    };

  // F2-02: duyệt / từ chối biên lai CK (qua API để báo PH).
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const handleReview = async (invoiceId: string, approve: boolean) => {
    setReviewingId(invoiceId);
    try {
      await apiFetch("/api/reminders", {
        method: "POST",
        body: JSON.stringify({ action: "review", invoiceId, approve }),
      });
      setInvoices((prev) =>
        prev.map((inv) =>
          inv.id === invoiceId
            ? {
                ...inv,
                proofStatus: approve ? "approved" : "rejected",
                status: approve ? "paid" : inv.status,
                paidAt: approve ? new Date().toISOString() : inv.paidAt,
              }
            : inv
        )
      );
      toast.success(approve ? "Đã duyệt, hóa đơn chuyển sang Đã đóng." : "Đã từ chối, PH nộp lại biên lai.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không duyệt được.");
    } finally {
      setReviewingId(null);
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const selectedStudent = students.find(s => s.id === formData.studentId);
      const selectedClass = classes.find(c => c.id === formData.classId);

      if (editingInvoice) {
        await BillingService.updateInvoice(editingInvoice.id, {
          studentId: formData.studentId,
          studentName: selectedStudent?.name || editingInvoice.studentName,
          classId: formData.classId,
          className: selectedClass?.name || editingInvoice.className,
          month: formData.month,
          amount: formData.amount,
          status: formData.status,
          paidAt: formData.status === "paid" ? new Date().toISOString() : undefined,
        });
        setInvoices(prev =>
          prev
            .map(inv =>
              inv.id === editingInvoice.id
                ? {
                    ...inv,
                    studentId: formData.studentId,
                    studentName: selectedStudent?.name || inv.studentName,
                    classId: formData.classId,
                    className: selectedClass?.name || inv.className,
                    month: formData.month,
                    monthKey: toMonthKey(formData.month),
                    amount: formData.amount,
                    status: formData.status,
                    paidAt: formData.status === "paid" ? new Date().toISOString() : undefined,
                  }
                : inv
            )
            .sort((a, b) => b.monthKey.localeCompare(a.monthKey))
        );
      } else {
        const pickedClass = classes.find((c) => c.id === formData.classId);
        if (isTeacher && user && pickedClass?.teacherId !== user.uid) {
          setFormError("Bạn chỉ được tạo bill cho lớp mình dạy.");
          return;
        }
        const newInv = await BillingService.createInvoice({
          studentId: formData.studentId,
          studentName: selectedStudent?.name || "Học viên",
          classId: formData.classId,
          className: selectedClass?.name || "Lớp học Guitar",
          month: formData.month,
          amount: formData.amount,
          // GV tạo bill luôn pending (rules chặn GV tạo bill paid sẵn).
          status: isTeacher ? "pending" : formData.status,
          paidAt: !isTeacher && formData.status === "paid" ? new Date().toISOString() : undefined,
          createdByUid: user?.uid,
        });
        setInvoices(prev =>
          [...prev, newInv].sort((a, b) => b.monthKey.localeCompare(a.monthKey))
        );
      }

      setShowModal(false);
      setEditingInvoice(null);
      toast.success(editingInvoice ? "Đã lưu thay đổi." : "Đã tạo hóa đơn.");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Không lưu được hóa đơn.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenCreate = () => {
    setEditingInvoice(null);
    setFormError(null);
    setFormData({
      studentId: students[0]?.id || "",
      classId: classes[0]?.id || "",
      month: `${new Date().getMonth() + 1}/${new Date().getFullYear()}`,
      amount: classes[0]?.tuitionRate ?? 800000,
      status: "pending",
    });
    setShowModal(true);
  };

  const handleOpenEdit = (inv: Invoice) => {
    setEditingInvoice(inv);
    setFormError(null);
    setFormData({
      studentId: inv.studentId,
      classId: inv.classId,
      month: inv.month,
      amount: inv.amount,
      status: inv.status,
    });
    setShowModal(true);
  };

  const confirmDelete = async () => {    if (!deletingInvoice) return;
    setDeleting(true);
    try {
      await BillingService.deleteInvoice(deletingInvoice.id);
      setInvoices(prev => prev.filter(inv => inv.id !== deletingInvoice.id));
      setDeletingInvoice(null);
      toast.success("Đã xóa hóa đơn.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không xóa được hóa đơn.");
    } finally {
      setDeleting(false);
    }
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(amount);
  };

  function toMonthKey(month: string): string {
    const m = month.trim().match(/^(\d{1,2})\/(\d{4})$/);
    return m ? `${m[2]}-${m[1].padStart(2, "0")}` : month;
  }

  const totalPaid = invoices.filter(inv => inv.status === "paid").reduce((sum, inv) => sum + inv.amount, 0);
  const totalPending = invoices.filter(inv => inv.status === "pending").reduce((sum, inv) => sum + inv.amount, 0);

  // F2-02+: bill máy soạn chờ chủ duyệt mới hiệu lực (GV không duyệt thay).
  const unchecked = invoices.filter((inv) => inv.ownerChecked === false);
  const [confirming, setConfirming] = useState(false);
  const handleConfirmMonth = async () => {
    if (unchecked.length === 0) return;
    setConfirming(true);
    try {
      await Promise.all(unchecked.map((inv) => BillingService.updateInvoice(inv.id, { ownerChecked: true })));
      setInvoices((prev) => prev.map((inv) => (inv.ownerChecked === false ? { ...inv, ownerChecked: true } : inv)));
      toast.success(`Đã duyệt ${unchecked.length} bill tháng. Phụ huynh thấy để đóng.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không duyệt được.");
    } finally {
      setConfirming(false);
    }
  };

  const filteredInvoices = invoices.filter(inv => {
    if (filterStatus === "all") return true;
    return inv.status === filterStatus;
  });

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white">Quản lý Học phí</h2>
        </div>
        <TableSkeleton rows={6} cols={6} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white">Quản lý Học phí</h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Tạo hóa đơn, theo dõi trạng thái thanh toán và quản lý doanh thu lớp học.</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:gap-3">
          {isAdmin && (
            <Button size="lg" variant="outline" className="w-full sm:w-auto" onClick={() => { setShowBatchModal(true); setBatchResult(null); }}>
              Tạo phí tháng
            </Button>
          )}
          <Button size="lg" className="w-full sm:w-auto" onClick={handleOpenCreate}>
            <Plus className="h-4 w-4" />
            Tạo hóa đơn học phí
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Tổng cộng đã thu</p>
          <p className="mt-2 text-lg font-bold text-emerald-600 dark:text-emerald-400">{formatCurrency(totalPaid)}</p>
        </Card>
        <Card className="p-5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Chưa đóng (Còn thiếu)</p>
          <p className="mt-2 text-lg font-bold text-rose-500">{formatCurrency(totalPending)}</p>
        </Card>
        <Card className="p-5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Tổng tiền hóa đơn</p>
          <p className="mt-2 text-lg font-bold text-neutral-900 dark:text-white">{formatCurrency(totalPaid + totalPending)}</p>
        </Card>
      </div>

      {isAdmin && unchecked.length > 0 && (
        <Card className="border-amber-200 bg-amber-50 p-5 dark:border-amber-900 dark:bg-amber-950/30">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-bold">Có {unchecked.length} bill tháng {unchecked[0].month} máy soạn chờ chủ duyệt</p>
              <p className="mt-1 text-[11px] text-neutral-500">Duyệt thì phụ huynh mới thấy để đóng. GV không duyệt thay.</p>
            </div>
            <Button size="sm" onClick={handleConfirmMonth} disabled={confirming}>
              {confirming ? "Đang duyệt..." : `Duyệt ${unchecked.length} bill`}
            </Button>
          </div>
        </Card>
      )}

      <div className="flex gap-6 border-b border-neutral-200/50 dark:border-neutral-800/50">
        {(["all", "paid", "pending"] as const).map((status) => (
          <button
            key={status}
            onClick={() => setFilterStatus(status)}
            className={`border-b-2 pb-3 text-xs font-semibold transition-all ${filterStatus === status
                ? "border-brand text-brand-dark dark:border-brand-light dark:text-brand-light"
                : "border-transparent text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
              }`}
          >
            {status === "all" ? "Tất cả" : status === "paid" ? "Đã đóng" : "Chưa đóng"}
          </button>
        ))}
      </div>

      {filteredInvoices.length > 0 ? (
        <Table>
          <TableHead
            columns={[
              { label: "Tên học viên" },
              { label: "Lớp học" },
              { label: "Tháng", align: "center" },
              { label: "Số tiền", align: "right" },
              { label: "Tình trạng", align: "center" },
              { label: "Biên lai", align: "center" },
              { label: "Hành động", align: "center" },
            ]}
          />
          <tbody>
            {filteredInvoices.map((inv) => (
              <TableRow key={inv.id}>
                <TableCell className="font-bold text-neutral-800 dark:text-neutral-200">
                  {inv.studentName}
                </TableCell>
                <TableCell className="text-neutral-500 dark:text-neutral-400">
                  {inv.className}
                </TableCell>
                <TableCell className="text-center font-semibold text-neutral-500 dark:text-neutral-500">
                  {inv.month}
                </TableCell>
                <TableCell className="text-right font-bold text-neutral-900 dark:text-white">
                  {formatCurrency(inv.amount)}
                </TableCell>
                <TableCell className="text-center">
                  <div className="flex flex-col items-center gap-1">
                    <Badge variant={inv.status === "paid" ? "emerald" : "rose"}>
                      {inv.status === "paid" ? "Đã thanh toán" : "Chưa thanh toán"}
                    </Badge>
                    {inv.ownerChecked === false && (
                      <Badge variant="neutral">Chờ chủ duyệt</Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-center">
                  {(inv.proofStatus ?? "none") === "none" ? (
                    <span className="text-[11px] text-neutral-400">—</span>
                  ) : (
                    <div className="flex flex-col items-center gap-1">
                      {inv.proofUrl && (
                        <a href={inv.proofUrl} target="_blank" rel="noreferrer" className="text-[11px] font-semibold underline">
                          Xem ảnh
                        </a>
                      )}
                      <Badge variant={inv.proofStatus === "approved" ? "emerald" : inv.proofStatus === "submitted" ? "neutral" : "rose"}>
                        {inv.proofStatus === "approved" ? "Đã duyệt" : inv.proofStatus === "submitted" ? "Chờ duyệt" : "Bị từ chối"}
                      </Badge>
                    </div>
                  )}
                </TableCell>
                <TableCell className="text-center">
                  <div className="flex items-center justify-center gap-1.5">
                    {inv.proofStatus === "submitted" && inv.status === "pending" ? (
                      <>
                        <Button
                          variant="emerald"
                          size="sm"
                          disabled={reviewingId === inv.id}
                          onClick={() => handleReview(inv.id, true)}
                        >
                          {reviewingId === inv.id ? "Đang duyệt..." : "Duyệt bill"}
                        </Button>
                        <Button
                          variant="rose"
                          size="sm"
                          disabled={reviewingId === inv.id}
                          onClick={() => handleReview(inv.id, false)}
                        >
                          Từ chối
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant={inv.status === "paid" ? "rose" : "emerald"}
                        size="sm"
                        onClick={() => handleToggleStatus(inv.id, inv.status)}
                      >
                        <RefreshCw className="h-3 w-3" />
                        {inv.status === "paid" ? "Đổi sang Chưa đóng" : "Xác nhận Đã đóng"}
                      </Button>
                    )}
                    {isAdmin && (
                      <>
                        {inv.status === "paid" && (
                          <Button variant="ghost" size="icon" onClick={() => setReceiptInvoice(inv)} title="In biên lai">
                            <Printer className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button variant="ghost" size="icon" onClick={() => handleOpenEdit(inv)} title="Sửa hóa đơn">
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="danger" size="icon" onClick={() => setDeletingInvoice(inv)} title="Xóa hóa đơn">
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </tbody>
        </Table>
      ) : (
        <Card>
          <EmptyState message="Không tìm thấy hóa đơn nào phù hợp." />
        </Card>
      )}

      {showModal && (
        <Modal title={editingInvoice ? "Sửa hóa đơn học phí" : "Tạo hóa đơn học phí mới"} onClose={() => { setShowModal(false); setEditingInvoice(null); }}>
          <form className="mt-4 space-y-4" onSubmit={handleCreateInvoice}>
            {formError && (
              <p className="rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-600">{formError}</p>
            )}
            <Select
              label="Học viên nhận hóa đơn"
              value={formData.studentId}
              onChange={(e) => setFormData({ ...formData, studentId: e.target.value })}
            >
              {students.map((student) => (
                <option key={student.id} value={student.id}>{student.name}</option>
              ))}
            </Select>

            <Select
              label="Lớp học tính học phí"
              value={formData.classId}
              onChange={(e) => {
                const cls = classes.find(c => c.id === e.target.value);
                setFormData(prev => ({
                  ...prev,
                  classId: e.target.value,
                  amount: cls?.tuitionRate ?? prev.amount,
                }));
              }}
            >
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>{cls.name}</option>
              ))}
            </Select>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Hóa đơn tháng"
                type="text"
                required
                placeholder="08/2026"
                value={formData.month}
                onChange={(e) => setFormData({ ...formData, month: e.target.value })}
              />
              <Input
                label="Số học phí (VND)"
                type="number"
                required
                value={formData.amount}
                onChange={(e) => setFormData({ ...formData, amount: Number(e.target.value) })}
              />
            </div>

            {!isTeacher && (
              <Select
                label="Trạng thái đóng phí"
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value as "paid" | "pending" })}
              >
                <option value="pending">Chưa thanh toán</option>
                <option value="paid">Đã thanh toán</option>
              </Select>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => { setShowModal(false); setEditingInvoice(null); }}>
                Hủy bỏ
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Đang lưu..." : editingInvoice ? "Lưu thay đổi" : "Tạo hóa đơn"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
      <ConfirmDialog
        open={deletingInvoice !== null}
        title="Xóa hóa đơn?"
        message={deletingInvoice ? `Xóa hóa đơn tháng ${deletingInvoice.month} của ${deletingInvoice.studentName} (${formatCurrency(deletingInvoice.amount)})? Không thể hoàn tác.` : ""}
        confirmLabel="Xóa hóa đơn"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeletingInvoice(null)}
      />
      {receiptInvoice && (
        <ReceiptModal
          invoice={receiptInvoice}
          org={org}
          collectorName={user?.displayName || user?.email || "Thu ngân"}
          onClose={() => setReceiptInvoice(null)}
          onPrinted={() => {
            import("@/modules/billing/container").then((m) =>
              m.logReceiptPrint(receiptInvoice.id, user?.uid ?? "").catch(() => {})
            );
          }}
        />
      )}
      {showBatchModal && (
        <Modal title="Tạo phí hàng loạt theo tháng" onClose={() => setShowBatchModal(false)}>
          <div className="mt-4 space-y-4">
            <Input
              label="Tháng cần tạo"
              type="text"
              placeholder="9/2026"
              value={batchMonth}
              onChange={(e) => { setBatchMonth(e.target.value); setBatchResult(null); }}
            />
            {batchPreview ? (
              <p className="rounded-xl bg-neutral-50 p-3 text-xs text-neutral-600 dark:bg-neutral-950 dark:text-neutral-400">
                Sẽ tạo <span className="font-bold text-neutral-900 dark:text-white">{batchPreview.create}</span> hóa đơn,
                bỏ qua <span className="font-bold">{batchPreview.skip}</span> (đã có).
                Chỉ tính lớp đang hoạt động (gói buổi + bảo lưu loại lúc xác nhận).
              </p>
            ) : (
              <p className="rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-600">
                Tháng phải dạng M/YYYY (VD 9/2026).
              </p>
            )}
            {batchResult && (
              <p className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-xs text-emerald-700">
                Đã tạo {batchResult.created}, bỏ qua {batchResult.skipped} hóa đơn trùng.
              </p>
            )}
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => setShowBatchModal(false)}>
                Đóng
              </Button>
              <Button onClick={handleBatchCreate} disabled={batchRunning || !batchPreview || batchPreview.create === 0}>
                {batchRunning ? "Đang tạo..." : "Xác nhận tạo"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}