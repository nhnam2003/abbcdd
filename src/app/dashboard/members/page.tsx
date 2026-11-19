"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/context/auth-context";
import ProtectedRoute from "@/components/protected-route";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Modal from "@/components/ui/modal";
import Loading from "@/components/ui/loading";
import EmptyState from "@/components/ui/empty-state";
import { apiFetch } from "@/lib/api-client";

interface Member {
  uid: string;
  email: string | null;
  displayName: string | null;
  role: string | null;
  disabled: boolean;
}

const roleLabels: Record<string, string> = {
  owner: "Chủ quán",
  admin: "Quản trị",
  teacher: "Giáo viên",
  student: "Học viên",
};

function MembersInner() {
  const { user } = useAuth();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ email: "", password: "", name: "", role: "teacher" });
  const [linkIds, setLinkIds] = useState<string[]>([]);
  const [allStudents, setAllStudents] = useState<{ id: string; name: string }[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    try {
      const data = (await apiFetch("/members")) as { members: Member[] };
      setMembers(data.members);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được danh sách.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = (await apiFetch("/members")) as { members: Member[] };
        if (!cancelled) setMembers(data.members);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Không tải được danh sách.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const openCreate = async () => {
    setForm({ email: "", password: "", name: "", role: "teacher" });
    setLinkIds([]);
    setShowModal(true);
    try {
      const { StudentService } = await import("@/services/student.service");
      const list = await StudentService.getAllStudents();
      setAllStudents(list.map((s) => ({ id: s.id, name: s.name })));
    } catch {
      setAllStudents([]);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      await apiFetch("/members", {
        method: "POST",
        body: JSON.stringify({
          email: form.email,
          password: form.password,
          displayName: form.name,
          role: form.role,
          linkedStudentIds: form.role === "parent" || form.role === "student" ? linkIds : [],
        }),
      });
      setInfo(`Đã tạo ${form.email}. Báo họ đăng nhập và đổi mật khẩu ngay.`);
      setForm({ email: "", password: "", name: "", role: "teacher" });
      setLinkIds([]);
      setShowModal(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tạo được tài khoản.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleDisabled = async (m: Member) => {
    try {
      await apiFetch(`/members/${m.uid}`, {
        method: "PATCH",
        body: JSON.stringify({ disabled: !m.disabled }),
      });
      setMembers((prev) => prev.map((x) => (x.uid === m.uid ? { ...x, disabled: !x.disabled } : x)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không đổi được trạng thái.");
    }
  };

  if (loading) return <Loading />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-lg font-bold">Thành viên tổ chức</h2>
          <p className="text-xs text-neutral-500">Tạo tài khoản GV/HV/phụ huynh, khóa/mở đăng nhập. Không cần superadmin.</p>
        </div>
        <Button size="lg" className="w-full sm:w-auto" onClick={openCreate}>
          Tạo tài khoản
        </Button>
      </div>

      {error && <p className="rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-600">{error}</p>}
      {info && <p className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-xs text-emerald-700">{info}</p>}

      {members.length > 0 ? (
        <Card className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {members.map((m) => (
            <div key={m.uid} className="flex flex-col gap-2 p-4 text-xs sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-bold">
                  {m.displayName || m.email} {m.disabled && <span className="text-rose-500">(đã khóa)</span>}
                </p>
                <p className="text-neutral-400">{m.email} · {roleLabels[m.role ?? ""] ?? m.role}</p>
              </div>
              {m.uid !== user?.uid && m.role !== "owner" && (
                <Button variant="outline" size="sm" onClick={() => handleToggleDisabled(m)}>
                  {m.disabled ? "Mở khóa" : "Khóa"}
                </Button>
              )}
            </div>
          ))}
        </Card>
      ) : (
        <Card><EmptyState message="Chưa có thành viên nào." /></Card>
      )}

      {showModal && (
        <Modal title="Tạo tài khoản" onClose={() => setShowModal(false)}>
          <form className="mt-4 space-y-4" onSubmit={handleCreate}>
            <Input label="Tên hiển thị" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Trần Thị B" />
            <Input label="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="gv@example.com" />
            <Input label="Mật khẩu tạm (≥6 ký tự)" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Báo đổi ngay" />
            <Select label="Vai trò" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="teacher">Giáo viên</option>
              <option value="student">Học viên</option>
              <option value="parent">Phụ huynh</option>
              {user?.role === "owner" && <option value="admin">Quản trị</option>}
            </Select>
            {(form.role === "parent" || form.role === "student") && (
              <div>
                <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                  Liên kết học viên (portal chỉ hiện những em này)
                </p>
                {allStudents.length > 0 ? (
                  <div className="max-h-40 space-y-1.5 overflow-y-auto">
                    {allStudents.map((s) => (
                      <label key={s.id} className="flex items-center gap-2 rounded-lg bg-neutral-50 px-3 py-2 text-xs dark:bg-neutral-950">
                        <input
                          type="checkbox"
                          checked={linkIds.includes(s.id)}
                          onChange={(e) =>
                            setLinkIds((prev) =>
                              e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id)
                            )
                          }
                          className="h-4 w-4 accent-brand"
                        />
                        {s.name}
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-neutral-400">Chưa có học viên nào để liên kết.</p>
                )}
              </div>
            )}
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => setShowModal(false)}>Hủy bỏ</Button>
              <Button type="submit" disabled={submitting}>{submitting ? "Đang tạo..." : "Tạo tài khoản"}</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export default function MembersPage() {
  return (
    <ProtectedRoute allowedRoles={["owner", "admin"]}>
      <MembersInner />
    </ProtectedRoute>
  );
}
