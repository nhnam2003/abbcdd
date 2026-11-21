"use client";

import { useState } from "react";
import { useAuth } from "@/context/auth-context";
import { AuthService, toVietnameseAuthError } from "@/services/auth.service";
import ProtectedRoute from "@/components/protected-route";
import Card from "@/components/ui/card";
import Input from "@/components/ui/input";
import Button from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { useEffect } from "react";
import { DEFAULT_PREFS } from "@/modules/notifications/domain";
import { getPrefsRepo } from "@/modules/notifications/container";

function ProfileInner() {
  const { user } = useAuth();
  const toast = useToast();
  const [prefs, setPrefs] = useState({ ...DEFAULT_PREFS });
  const [prefsLoaded, setPrefsLoaded] = useState(false);

  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const p = await getPrefsRepo().get(user.uid);
        if (p) setPrefs({ ...DEFAULT_PREFS, overdueFee: p.overdueFee, classTomorrow: p.classTomorrow, teacherLeave: p.teacherLeave, paymentProof: p.paymentProof ?? true, autoBill: p.autoBill ?? true });
      } catch {}
      setPrefsLoaded(true);
    })();
  }, [user]);

  const togglePref = async (key: keyof typeof prefs) => {
    if (!user?.orgId || !prefsLoaded) return;
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    try {
      await getPrefsRepo().save({ uid: user.uid, orgId: user.orgId, ...next });
      toast.success("Đã lưu tùy chọn nhắc.");
    } catch {
      setPrefs(prefs);
      toast.error("Không lưu được tùy chọn.");
    }
  };
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (newPw.length < 6) {
      setError("Mật khẩu mới tối thiểu 6 ký tự.");
      return;
    }
    if (newPw !== confirmPw) {
      setError("Xác nhận mật khẩu chưa khớp.");
      return;
    }
    setLoading(true);
    try {
      await AuthService.changePassword(newPw);
      setInfo("Đổi mật khẩu thành công. Lần sau hãy đăng nhập bằng mật khẩu mới.");
      setNewPw("");
      setConfirmPw("");
    } catch (err: unknown) {
      setError(toVietnameseAuthError((err as { code?: string }).code));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Hồ sơ tài khoản</h1>
        <p className="mt-1 text-sm text-neutral-500">Xem quyền và đổi mật khẩu Supabase Auth.</p>
      </div>
      <Card className="p-6">
        <div className="space-y-2 text-sm">
          <p>
            <span className="text-neutral-500">Họ tên: </span>
            <span className="font-medium">{user?.displayName ?? "—"}</span>
          </p>
          <p>
            <span className="text-neutral-500">Email: </span>
            <span className="font-medium">{user?.email ?? "—"}</span>
          </p>
          <p>
            <span className="text-neutral-500">Vai trò: </span>
            <span className="font-semibold text-orange-500">{user?.role}</span>
          </p>
          <p>
            <span className="text-neutral-500">UID: </span>
            <span className="font-mono text-xs">{user?.uid}</span>
          </p>
        </div>
      </Card>
      <Card className="p-6">
        <h2 className="text-base font-semibold">Nhắc tự động</h2>
        <p className="mt-1 text-xs text-neutral-500">Bật/tắt từng loại nhắc dành cho bạn.</p>
        <div className="mt-4 space-y-3">
          {(
            [
              ["overdueFee", "Nhắc phí quá hạn", "Hóa đơn quá hạn 7 ngày"],
              ["classTomorrow", "Nhắc lịch ngày mai", "Tối hôm trước có lớp"],
              ["teacherLeave", "Báo nghỉ + lịch bù", "GV báo nghỉ lớp của con"],
              ["paymentProof", "Biên lai chuyển khoản", "Nộp bill và kết quả duyệt"],
              ["autoBill", "Bill tháng máy soạn", "Báo khi có bill tháng chờ duyệt"],
            ] as const
          ).map(([key, label, desc]) => (
            <label key={key} className="flex items-center justify-between gap-3 text-sm">
              <span>
                <span className="font-medium">{label}</span>
                <span className="block text-xs text-neutral-400">{desc}</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={prefs[key]}
                onClick={() => togglePref(key)}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${prefs[key] ? "bg-emerald-500" : "bg-neutral-300 dark:bg-neutral-700"}`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${prefs[key] ? "left-[22px]" : "left-0.5"}`}
                />
              </button>
            </label>
          ))}
        </div>
      </Card>
      <Card className="p-6">
        <h2 className="text-base font-semibold">Đổi mật khẩu</h2>
        <form onSubmit={handleChange} className="mt-4 space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-600">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {info && (
            <div className="flex items-start gap-2 rounded-xl border border-green-100 bg-green-50 p-3 text-xs text-green-700">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{info}</span>
            </div>
          )}
          <Input
            label="Mật khẩu mới"
            type="password"
            autoComplete="new-password"
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            required
          />
          <Input
            label="Nhập lại mật khẩu mới"
            type="password"
            autoComplete="new-password"
            value={confirmPw}
            onChange={(e) => setConfirmPw(e.target.value)}
            required
          />
          <Button type="submit" disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Đang đổi...
              </>
            ) : (
              "Đổi mật khẩu"
            )}
          </Button>
        </form>
      </Card>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <ProtectedRoute allowedRoles={["admin", "teacher", "student"]}>
      <ProfileInner />
    </ProtectedRoute>
  );
}
