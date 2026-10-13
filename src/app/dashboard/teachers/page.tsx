"use client";

import { useEffect, useState } from "react";
import ProtectedRoute from "@/components/protected-route";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Modal from "@/components/ui/modal";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import EmptyState from "@/components/ui/empty-state";
import { CardSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import DatePicker from "@/components/ui/date-picker";
import TimePicker from "@/components/ui/time-picker";
import { Plus, Edit2, Trash2, Phone, Mail, AlertTriangle } from "lucide-react";
import { getTeacherRepo } from "@/modules/teachers/container";
import {
  SPECIALTIES,
  isContractExpired,
  isContractExpiringSoon,
  contractDaysLeft,
  type Teacher,
  type Availability,
} from "@/modules/teachers/domain";

const DAYS = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ Nhật"];

const emptyForm = {
  name: "",
  phone: "",
  email: "",
  specialties: [] as Teacher["specialties"],
  contractType: "parttime" as Teacher["contract"]["type"],
  contractFrom: new Date().toISOString().split("T")[0],
  contractTo: "",
  hourlyRate: 200000,
  availability: [] as Availability[],
  active: true,
};

function TeachersInner() {
  const toast = useToast();
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Teacher | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        setTeachers(await getTeacherRepo().list());
      } catch {
        toast.error("Không tải được danh sách giáo viên.");
      } finally {
        setLoading(false);
      }
    })();
  }, [toast]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormError(null);
    setShowModal(true);
  };

  const openEdit = (t: Teacher) => {
    setEditing(t);
    setFormError(null);
    setForm({
      name: t.name,
      phone: t.phone,
      email: t.email || "",
      specialties: t.specialties,
      contractType: t.contract.type,
      contractFrom: t.contract.from,
      contractTo: t.contract.to,
      hourlyRate: t.contract.hourlyRate,
      availability: t.availability,
      active: t.active,
    });
    setShowModal(true);
  };

  const toggleSpecialty = (s: Teacher["specialties"][number]) => {
    setForm((f) => ({
      ...f,
      specialties: f.specialties.includes(s) ? f.specialties.filter((x) => x !== s) : [...f.specialties, s],
    }));
  };

  const addSlot = () => {
    setForm((f) => ({ ...f, availability: [...f.availability, { dayOfWeek: "Thứ 2", from: "18:00", to: "21:00" }] }));
  };

  const editSlot = (i: number, patch: Partial<Availability>) => {
    setForm((f) => ({
      ...f,
      availability: f.availability.map((s, j) => (j === i ? { ...s, ...patch } : s)),
    }));
  };

  const removeSlot = (i: number) => {
    setForm((f) => ({ ...f, availability: f.availability.filter((_, j) => j !== i) }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const input = {
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || undefined,
        specialties: form.specialties,
        contract: {
          type: form.contractType,
          from: form.contractFrom,
          to: form.contractTo || "2099-12-31",
          hourlyRate: Number(form.hourlyRate),
        },
        availability: form.availability,
        active: form.active,
      };
      if (editing) {
        await getTeacherRepo().update(editing.id, input);
        setTeachers((prev) => prev.map((t) => (t.id === editing.id ? { ...t, ...input } : t)));
        toast.success("Đã lưu hồ sơ giáo viên.");
      } else {
        const created = await getTeacherRepo().create(input);
        setTeachers((prev) => [created, ...prev]);
        toast.success("Đã thêm giáo viên.");
      }
      setShowModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Không lưu được.");
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!deletingId) return;
    setDeleting(true);
    try {
      await getTeacherRepo().delete(deletingId);
      setTeachers((prev) => prev.filter((t) => t.id !== deletingId));
      setDeletingId(null);
      toast.success("Đã xóa giáo viên.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không xóa được.");
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <h2 className="text-lg font-bold">Giáo viên</h2>
        <CardSkeleton />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white">Giáo viên</h2>
          <p className="text-xs text-neutral-500">Hồ sơ, hợp đồng, chuyên môn và lịch rảnh theo tuần.</p>
        </div>
        <Button size="lg" className="w-full sm:w-auto" onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Thêm giáo viên
        </Button>
      </div>

      {teachers.length > 0 ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {teachers.map((t) => {
            const expired = isContractExpired(t.contract.to);
            const soon = !expired && isContractExpiringSoon(t.contract.to);
            return (
              <Card key={t.id} className="p-6">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-sm font-bold">{t.name}</h3>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {t.specialties.map((s) => (
                        <span key={s} className="rounded-full bg-neutral-100 px-2 py-0.5 text-[9px] font-bold text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon" onClick={() => openEdit(t)} title="Sửa">
                      <Edit2 className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="danger" size="icon" onClick={() => setDeletingId(t.id)} title="Xóa">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
                {(expired || soon) && (
                  <p className={`mt-3 flex items-center gap-1.5 rounded-lg p-2 text-[11px] font-semibold ${expired ? "bg-rose-50 text-rose-600" : "bg-amber-50 text-amber-700"}`}>
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {expired ? "Hợp đồng đã hết hạn" : `Hợp đồng còn ${contractDaysLeft(t.contract.to)} ngày`}
                  </p>
                )}
                <div className="mt-4 space-y-2 border-t border-neutral-100 pt-4 text-xs font-semibold text-neutral-500 dark:border-neutral-800">
                  <div className="flex items-center gap-2">
                    <Phone className="h-4 w-4 text-neutral-400" />
                    <span>{t.phone}</span>
                  </div>
                  {t.email && (
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4 text-neutral-400" />
                      <span className="truncate">{t.email}</span>
                    </div>
                  )}
                  <p>
                    Hợp đồng {t.contract.type === "fulltime" ? "toàn thời gian" : t.contract.type === "parttime" ? "bán thời gian" : "tự do"} ·{" "}
                    {new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(t.contract.hourlyRate)}/giờ
                  </p>
                  <p className={!t.active ? "text-rose-500" : ""}>{t.active ? "Đang hợp tác" : "Đã ngưng"}</p>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card><EmptyState message="Chưa có giáo viên nào." /></Card>
      )}

      {showModal && (
        <Modal title={editing ? "Sửa hồ sơ giáo viên" : "Thêm giáo viên"} onClose={() => setShowModal(false)}>
          <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
            {formError && (
              <p className="rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-600">{formError}</p>
            )}
            <Input label="Họ tên" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input label="Số điện thoại" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              <Input label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-neutral-400">Chuyên môn</p>
              <div className="flex gap-2">
                {SPECIALTIES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => toggleSpecialty(s)}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold ${form.specialties.includes(s) ? "border-brand bg-brand/10 text-brand-dark" : "border-neutral-200 text-neutral-400"}`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select label="Loại hợp đồng" value={form.contractType} onChange={(e) => setForm({ ...form, contractType: e.target.value as typeof form.contractType })}>
                <option value="parttime">Bán thời gian</option>
                <option value="fulltime">Toàn thời gian</option>
                <option value="freelance">Tự do</option>
              </Select>
              <Input label="Rate/giờ (VND)" type="number" required value={form.hourlyRate} onChange={(e) => setForm({ ...form, hourlyRate: Number(e.target.value) })} />
              <DatePicker label="Hợp đồng từ ngày" value={form.contractFrom} onChange={(v) => setForm({ ...form, contractFrom: v })} required />
              <DatePicker label="Đến ngày (trống = dài hạn)" value={form.contractTo} onChange={(v) => setForm({ ...form, contractTo: v })} />
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Lịch rảnh trong tuần</p>
                <Button type="button" variant="outline" size="sm" onClick={addSlot}>+ Khung giờ</Button>
              </div>
              {form.availability.map((s, i) => (
                <div key={i} className="mb-2 grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2">
                  <Select label="" value={s.dayOfWeek} onChange={(e) => editSlot(i, { dayOfWeek: e.target.value })}>
                    {DAYS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </Select>
                  <TimePicker value={s.from} onChange={(v) => editSlot(i, { from: v })} />
                  <TimePicker value={s.to} onChange={(v) => editSlot(i, { to: v })} />
                  <Button type="button" variant="ghost" size="sm" onClick={() => removeSlot(i)}>Xóa</Button>
                </div>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="h-4 w-4 accent-brand" />
              Đang hợp tác
            </label>
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => setShowModal(false)}>Hủy bỏ</Button>
              <Button type="submit" disabled={submitting}>{submitting ? "Đang lưu..." : "Lưu"}</Button>
            </div>
          </form>
        </Modal>
      )}
      <ConfirmDialog
        open={deletingId !== null}
        title="Xóa giáo viên?"
        message="Hồ sơ giáo viên sẽ mất. Lớp đang phân công giữ nguyên tên (sửa lại khi cần)."
        confirmLabel="Xóa giáo viên"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeletingId(null)}
      />
    </div>
  );
}

export default function TeachersPage() {
  return (
    <ProtectedRoute allowedRoles={["owner", "admin"]}>
      <TeachersInner />
    </ProtectedRoute>
  );
}
