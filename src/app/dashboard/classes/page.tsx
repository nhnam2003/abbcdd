"use client";

import { useEffect, useState } from "react";
import { ClassService, GuitarClass } from "@/services/class.service";
import { StudentService, Student } from "@/services/student.service";
import { Plus, Edit2, Trash2, Calendar, Clock, DollarSign, User, Users } from "lucide-react";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import DayPicker from "@/components/ui/day-picker";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Modal from "@/components/ui/modal";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { CardSkeleton } from "@/components/ui/skeleton";
import EmptyState from "@/components/ui/empty-state";
import Badge from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { getTeacherRepo } from "@/modules/teachers/container";
import type { Teacher } from "@/modules/teachers/domain";

const initialFormData = {
  name: "",
  teacherId: "",
  teacherName: "",
  dayOfWeek: "Thứ 2",
  time: "18:00 - 19:30",
  tuitionRate: 800000,
  active: true,
};

export default function ClassesPage() {
  const toast = useToast();
  const [classes, setClasses] = useState<GuitarClass[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingClass, setEditingClass] = useState<GuitarClass | null>(null);
  const [formData, setFormData] = useState(initialFormData);
  const [formError, setFormError] = useState<string | null>(null);

  // P1-03: quản lý sĩ số
  const [managingClass, setManagingClass] = useState<GuitarClass | null>(null);
  const [enrollError, setEnrollError] = useState<string | null>(null);
  const [enrolling, setEnrolling] = useState(false);

  useEffect(() => {
    async function loadClasses() {
      try {
        const [classesData, studentsData, teachersData] = await Promise.all([
          ClassService.getAllClasses(),
          StudentService.getAllStudents(),
          getTeacherRepo().list().catch(() => [] as Teacher[]),
        ]);
        setClasses(classesData);
        setStudents(studentsData);
        setTeachers(teachersData.filter(t => t.active));
      } catch {
        toast.error("Không tải được danh sách. Kiểm tra mạng rồi thử lại.");
      } finally {
        setLoading(false);
      }
    }
    loadClasses();
  }, [toast]);

  const handleOpenCreate = () => {
    setEditingClass(null);
    setFormData(initialFormData);
    setShowModal(true);
  };

  const handleOpenEdit = (cls: GuitarClass) => {
    setEditingClass(cls);
    setFormData({
      name: cls.name,
      teacherId: cls.teacherId,
      teacherName: cls.teacherName,
      dayOfWeek: cls.schedule.dayOfWeek,
      time: cls.schedule.time,
      tuitionRate: cls.tuitionRate,
      active: cls.active,
    });
    setShowModal(true);
  };

  // GV được chọn (để cảnh báo ngoài giờ rảnh). Không có trong danh sách → nhập tay như cũ.
  const selectedTeacher = teachers.find(t => t.id === formData.teacherId || t.userId === formData.teacherId) ?? null;
  const outsideAvailability =
    selectedTeacher !== null &&
    selectedTeacher.availability.length > 0 &&
    !selectedTeacher.availability.some(a => a.dayOfWeek === formData.dayOfWeek);

  const handleTeacherSelect = (value: string) => {
    if (value === "__custom") {
      setFormData(prev => ({ ...prev, teacherId: "", teacherName: prev.teacherName }));
      return;
    }
    const t = teachers.find(x => x.id === value || x.userId === value);
    setFormData(prev => ({
      ...prev,
      teacherId: t ? t.userId ?? t.id : "",
      teacherName: t?.name ?? prev.teacherName,
    }));
  };

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteCounts, setDeleteCounts] = useState<{ invoices: number; sheets: number } | null>(null);

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    setDeleteCounts(null);
    try {
      const [{ BillingService }, { getSheetRepo }] = await Promise.all([
        import("@/services/billing.service"),
        import("@/modules/attendance/container"),
      ]);
      const [invs, sheets] = await Promise.all([
        BillingService.getAllInvoices().catch(() => []),
        getSheetRepo().listByClass(id).catch(() => []),
      ]);
      setDeleteCounts({
        invoices: invs.filter(i => i.classId === id).length,
        sheets: sheets.length,
      });
    } catch {
      setDeleteCounts({ invoices: 0, sheets: 0 });
    }
  };

  const confirmDelete = async () => {
    if (!deletingId) return;
    setDeleting(true);
    try {
      await ClassService.deleteClass(deletingId);
      setClasses((prev) => prev.filter((c) => c.id !== deletingId));
      setDeletingId(null);
      toast.success("Đã xóa lớp học.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không xóa được lớp học.");
    } finally {
      setDeleting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      if (editingClass) {
        await ClassService.updateClass(editingClass.id, {
          name: formData.name,
          teacherId: formData.teacherId || editingClass.teacherId,
          teacherName: formData.teacherName,
          schedule: {
            dayOfWeek: formData.dayOfWeek,
            time: formData.time,
          },
          tuitionRate: formData.tuitionRate,
          active: formData.active,
        });
        setClasses(
          classes.map((c) =>
            c.id === editingClass.id
              ? {
                  ...c,
                  name: formData.name,
                  teacherId: formData.teacherId || editingClass.teacherId,
                  teacherName: formData.teacherName,
                  schedule: { dayOfWeek: formData.dayOfWeek, time: formData.time },
                  tuitionRate: formData.tuitionRate,
                  active: formData.active,
                }
              : c
          )
        );
      } else {
        // Ưu tiên GV chọn từ danh sách; nhập tay thì nối theo tên để check trùng lịch có tác dụng.
        const picked = teachers.find(t => t.id === formData.teacherId || t.userId === formData.teacherId);
        const sameNameClass = !picked
          ? classes.find(c => c.teacherName.trim().toLowerCase() === formData.teacherName.trim().toLowerCase())
          : undefined;
        const created = await ClassService.createClass({
          name: formData.name,
          teacherId: picked ? picked.userId ?? picked.id : sameNameClass?.teacherId ?? "u-teacher-" + Date.now(),
          teacherName: picked?.name ?? formData.teacherName,
          studentIds: [],
          schedule: {
            dayOfWeek: formData.dayOfWeek,
            time: formData.time,
          },
          tuitionRate: formData.tuitionRate,
          active: formData.active,
        });
        setClasses([...classes, created]);
      }
      setShowModal(false);
      toast.success(editingClass ? "Đã lưu thay đổi." : "Đã tạo lớp học.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Không lưu được lớp học.";
      // P1-04: gợi ý ngày trống khi trùng lịch (so theo tên GV, cầu nối tới F1-01).
      if (msg.includes("đã có lớp")) {
        const days = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ Nhật"];
        const busy = new Set(
          classes
            .filter(c =>
              c.id !== editingClass?.id && c.active &&
              c.teacherName.trim().toLowerCase() === formData.teacherName.trim().toLowerCase()
            )
            .map(c => c.schedule.dayOfWeek)
        );
        const free = days.filter(d => !busy.has(d)).slice(0, 3);
        setFormError(free.length ? `${msg} Thử các thứ còn trống: ${free.join(", ")}.` : msg);
      } else {
        setFormError(msg);
      }
    }
  };

  const handleEnroll = async (studentId: string) => {
    if (!managingClass) return;
    setEnrolling(true);
    setEnrollError(null);
    try {
      await ClassService.enrollStudent(managingClass.id, studentId);
      const next = [...managingClass.studentIds, studentId];
      setClasses(prev => prev.map(c => (c.id === managingClass.id ? { ...c, studentIds: next } : c)));
      setManagingClass({ ...managingClass, studentIds: next });
      toast.success("Đã thêm học viên vào lớp.");
    } catch (err) {
      setEnrollError(err instanceof Error ? err.message : "Không thêm được học viên.");
    } finally {
      setEnrolling(false);
    }
  };

  const handleUnenroll = async (studentId: string) => {
    if (!managingClass) return;
    setEnrolling(true);
    setEnrollError(null);
    try {
      await ClassService.unenrollStudent(managingClass.id, studentId);
      const next = managingClass.studentIds.filter(s => s !== studentId);
      setClasses(prev => prev.map(c => (c.id === managingClass.id ? { ...c, studentIds: next } : c)));
      setManagingClass({ ...managingClass, studentIds: next });
      toast.success("Đã gỡ học viên khỏi lớp.");
    } catch (err) {
      setEnrollError(err instanceof Error ? err.message : "Không gỡ được học viên.");
    } finally {
      setEnrolling(false);
    }
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(amount);
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white">Danh sách Lớp học</h2>
        </div>
        <CardSkeleton />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white">Danh sách Lớp học</h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Xem và quản lý tất cả các lớp guitar đang mở và lịch giảng dạy.</p>
        </div>
        <Button size="lg" className="w-full sm:w-auto" onClick={handleOpenCreate}>
          <Plus className="h-4 w-4" />
          Tạo lớp mới
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {classes.length > 0 ? (
          classes.map((cls) => (
            <Card key={cls.id} className={`p-6 transition-all hover:scale-[1.01] ${!cls.active ? "opacity-60" : ""}`}>
              <div className="flex items-center justify-between">
                <Badge variant={cls.active ? "emerald" : "neutral"}>
                  <span className={`h-1.5 w-1.5 rounded-full ${cls.active ? "bg-emerald-500" : "bg-neutral-400"}`} />
                  {cls.active ? "Đang hoạt động" : "Tạm ngưng"}
                </Badge>
                <div className="flex items-center gap-2">
                  <Button variant="ghost" size="icon" onClick={() => { setManagingClass(cls); setEnrollError(null); }} title={`Sĩ số ${cls.studentIds.length}/${cls.maxStudents ?? 12}`}>
                    <Users className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => handleOpenEdit(cls)} title="Chỉnh sửa">
                    <Edit2 className="h-4 w-4" />
                  </Button>
                  <Button variant="danger" size="icon" onClick={() => handleDelete(cls.id)} title="Xóa">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <h3 className="mt-4 text-sm font-bold text-neutral-900 dark:text-white">{cls.name}</h3>

              <div className="mt-4 space-y-2 border-t border-neutral-100 pt-4 text-xs font-semibold text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                <div className="flex items-center gap-2">
                  <User className="h-4 w-4 text-neutral-400" />
                  <span>Giảng viên: {cls.teacherName}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-neutral-400" />
                  <span>Lịch học: {cls.schedule.dayOfWeek}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-neutral-400" />
                  <span>Thời gian: {cls.schedule.time}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-neutral-400" />
                  <span>Sĩ số: {cls.studentIds.length}/{cls.maxStudents ?? 12} học viên</span>
                </div>
                <div className="flex items-center gap-2">
                  <DollarSign className="h-4 w-4 text-neutral-400" />
                  <span>
                    Học phí: <span className="text-neutral-900 dark:text-white">{formatCurrency(cls.tuitionRate)}</span>/tháng
                  </span>
                </div>
              </div>
            </Card>
          ))
        ) : (
          <div className="col-span-full">
            <EmptyState message={'Không tìm thấy lớp học nào. Hãy bấm "Tạo lớp mới" để bắt đầu!'} />
          </div>
        )}
      </div>

      {showModal && (
        <Modal
          title={editingClass ? "Chỉnh sửa thông tin lớp" : "Tạo lớp học mới"}
          onClose={() => setShowModal(false)}
        >
          <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
            {formError && (
              <p className="rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-600">{formError}</p>
            )}
            <Input
              label="Tên lớp học"
              type="text"
              required
              placeholder="Lớp Guitar Fingerstyle B1"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            />

            <Select
              label="Giảng viên giảng dạy"
              value={teachers.some(t => (t.userId ?? t.id) === formData.teacherId) ? formData.teacherId : "__custom"}
              onChange={(e) => handleTeacherSelect(e.target.value)}
            >
              {teachers.map((t) => (
                <option key={t.id} value={t.userId ?? t.id}>{t.name}</option>
              ))}
              <option value="__custom">Khác (nhập tay)...</option>
            </Select>

            {(formData.teacherId === "" || !teachers.some(t => t.id === formData.teacherId)) && (
              <Input
                label="Tên giảng viên (nhập tay)"
                type="text"
                required
                placeholder="Thầy Nguyễn Hoàng"
                value={formData.teacherName}
                onChange={(e) => setFormData({ ...formData, teacherName: e.target.value })}
              />
            )}

            {outsideAvailability && selectedTeacher && (
              <p className="rounded-xl border border-amber-100 bg-amber-50 p-3 text-xs text-amber-700">
                Cảnh báo: {selectedTeacher.name} không rảnh {formData.dayOfWeek} (lịch rảnh:{" "}
                {selectedTeacher.availability.map(a => a.dayOfWeek).join(", ") || "chưa khai báo"}).
                Vẫn lưu được.
              </p>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <DayPicker
                label="Lịch trong tuần"
                value={formData.dayOfWeek}
                onChange={(v) => setFormData({ ...formData, dayOfWeek: v })}
              />
              <Input
                label="Giờ dạy (Ca học)"
                type="text"
                required
                placeholder="19:00 - 20:30"
                value={formData.time}
                onChange={(e) => setFormData({ ...formData, time: e.target.value })}
              />
            </div>

            <Input
              label="Học phí (VND / Tháng)"
              type="number"
              required
              value={formData.tuitionRate}
              onChange={(e) => setFormData({ ...formData, tuitionRate: Number(e.target.value) })}
            />

            <div className="flex items-center gap-2 py-2">
              <input
                id="active-toggle"
                type="checkbox"
                checked={formData.active}
                onChange={(e) => setFormData({ ...formData, active: e.target.checked })}
                className="h-4 w-4 rounded border-neutral-300 text-brand accent-brand focus:ring-brand dark:border-neutral-800 dark:accent-brand-light dark:focus:ring-brand-light"
              />
              <label htmlFor="active-toggle" className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                Lớp học đang mở tuyển sinh / Hoạt động
              </label>
            </div>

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
        title="Xóa lớp học?"
        message={deleteCounts
          ? `Lớp này có ${deleteCounts.invoices} hóa đơn + ${deleteCounts.sheets} buổi điểm danh. Xóa hết? Không thể hoàn tác.`
          : "Đang đếm dữ liệu liên quan..."}
        confirmLabel="Xóa lớp"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => { setDeletingId(null); setDeleteCounts(null); }}
      />
      {managingClass && (() => {
        const inClass = students.filter(s => managingClass.studentIds.includes(s.id));
        const outClass = students.filter(s => !managingClass.studentIds.includes(s.id));
        const max = managingClass.maxStudents ?? 12;
        const full = managingClass.studentIds.length >= max;
        return (
          <Modal title={`Sĩ số: ${managingClass.name}`} onClose={() => setManagingClass(null)}>
            <div className="mt-4 space-y-4">
              <p className="text-xs font-semibold text-neutral-500">
                {managingClass.studentIds.length}/{max} học viên{full ? " — lớp đã đầy" : ""}
              </p>
              {enrollError && (
                <p className="rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-600">{enrollError}</p>
              )}
              <div>
                <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-neutral-400">Trong lớp ({inClass.length})</p>
                {inClass.length > 0 ? (
                  <div className="space-y-1.5">
                    {inClass.map(s => (
                      <div key={s.id} className="flex items-center justify-between rounded-lg bg-neutral-50 px-3 py-2 text-xs dark:bg-neutral-950">
                        <span className="font-semibold">{s.name}</span>
                        <Button variant="ghost" size="sm" onClick={() => handleUnenroll(s.id)} disabled={enrolling}>
                          Gỡ
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-neutral-400">Lớp chưa có học viên nào.</p>
                )}
              </div>
              <div>
                <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-neutral-400">Ngoài lớp ({outClass.length})</p>
                {outClass.length > 0 ? (
                  <div className="max-h-48 space-y-1.5 overflow-y-auto">
                    {outClass.map(s => (
                      <div key={s.id} className="flex items-center justify-between rounded-lg border border-neutral-100 px-3 py-2 text-xs dark:border-neutral-800">
                        <span>{s.name} <span className="text-neutral-400">· {s.phoneNumber}</span></span>
                        <Button variant="outline" size="sm" onClick={() => handleEnroll(s.id)} disabled={enrolling || full}>
                          Thêm
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-neutral-400">Tất cả học viên đã trong lớp.</p>
                )}
              </div>
            </div>
          </Modal>
        );
      })()}
    </div>
  );
}