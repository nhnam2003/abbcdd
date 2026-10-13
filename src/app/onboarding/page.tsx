"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/context/auth-context";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import Input from "@/components/ui/input";
import Loading from "@/components/ui/loading";
import { identityGetOrg, identityUpdateOrg } from "@/modules/identity/container";
import { uploadOrgAsset } from "@/shared/infra/storage/supabase-upload";
import { ClassService } from "@/services/class.service";
import { Loader2 } from "lucide-react";

// Wizard setup tổ chức lần đầu cho chủ quán (M0-03). Chưa xong thì dashboard đá lại đây.
export default function OnboardingPage() {
  const { user, loading, refreshOrg } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [info, setInfo] = useState({ name: "", address: "", phone: "" });
  const [course, setCourse] = useState({ name: "", tuitionRate: 800000 });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (loading) return;
      if (!user) {
        router.replace("/login");
        return;
      }
      if (user.role !== "owner" && user.role !== "admin") {
        router.replace("/dashboard");
        return;
      }
      if (!user.orgId) {
        if (!cancelled) setChecking(false);
        return;
      }
      try {
        const org = await identityGetOrg(user.orgId);
        if (cancelled) return;
        if (org?.setupCompleted) {
          router.replace("/dashboard");
          return;
        }
        if (org?.name) setInfo((p) => ({ ...p, name: org.name }));
      } catch {
        // Offline: cho qua, lưu sau khi có mạng.
      } finally {
        if (!cancelled) setChecking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, loading, router]);

  if (loading || checking) return <Loading />;
  if (!user || !user.orgId) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center">
        <Card className="max-w-md p-8">
          <h2 className="text-xl font-semibold">Chưa có tổ chức</h2>
          <p className="mt-2 text-sm text-neutral-500">Tài khoản chưa thuộc tổ chức nào. Liên hệ quản trị viên.</p>
        </Card>
      </div>
    );
  }
  const orgId = user.orgId;

  const saveStep = async (patch: Parameters<typeof identityUpdateOrg>[1]) => {
    setError(null);
    setSaving(true);
    try {
      await identityUpdateOrg(orgId, patch);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không lưu được. Thử lại.");
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const handleLogo = async () => {
    if (!logoFile) {
      setError("Chọn file logo trước.");
      return;
    }
    try {
      const url = await uploadOrgAsset(orgId, "logo", logoFile);
      await saveStep({ logoUrl: url });
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload thất bại.");
    }
  };

  const handleBanner = async () => {
    try {
      if (bannerFile) {
        const url = await uploadOrgAsset(orgId, "banner", bannerFile);
        await saveStep({ bannerUrl: url });
      }
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload thất bại.");
    }
  };

  const handleInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!info.name.trim()) {
      setError("Vui lòng nhập tên quán.");
      return;
    }
    try {
      await saveStep({ name: info.name.trim(), address: info.address.trim(), phone: info.phone.trim() });
      setStep(4);
    } catch {}
  };

  const handleCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!course.name.trim()) {
      setError("Vui lòng nhập tên khóa học đầu tiên.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await ClassService.createClass({
        name: course.name.trim(),
        teacherId: user.uid,
        teacherName: user.displayName || "Chủ quán",
        studentIds: [],
        schedule: { dayOfWeek: "Thứ 2", time: "18:00 - 19:30" },
        tuitionRate: course.tuitionRate,
        active: true,
      });
      await identityUpdateOrg(orgId, { setupCompleted: true });
      await refreshOrg();
      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không lưu được.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col justify-center p-4 sm:p-6">
      <p className="text-center text-xs font-bold uppercase tracking-wider text-neutral-400">
        Thiết lập quán của bạn — bước {step}/4
      </p>
      <Card className="mt-4 p-6">
        {error && (
          <p className="mb-4 rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-600">{error}</p>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold">1. Logo quán</h2>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setLogoFile(e.target.files?.[0] ?? null)} className="block w-full text-xs" />
            <Button className="w-full" onClick={handleLogo} disabled={saving}>
              {saving ? <><Loader2 className="h-4 w-4 animate-spin" /> Đang tải lên...</> : "Tải logo lên và tiếp tục"}
            </Button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold">2. Banner / ảnh quán</h2>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setBannerFile(e.target.files?.[0] ?? null)} className="block w-full text-xs" />
            <div className="flex gap-3">
              <Button variant="outline" className="flex-1" onClick={() => setStep(3)}>Bỏ qua</Button>
              <Button className="flex-1" onClick={handleBanner} disabled={saving}>
                {saving ? <><Loader2 className="h-4 w-4 animate-spin" /> Đang tải...</> : "Tiếp tục"}
              </Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <form className="space-y-4" onSubmit={handleInfo}>
            <h2 className="text-lg font-bold">3. Thông tin quán</h2>
            <Input label="Tên quán" required value={info.name} onChange={(e) => setInfo({ ...info, name: e.target.value })} />
            <Input label="Địa chỉ" value={info.address} onChange={(e) => setInfo({ ...info, address: e.target.value })} />
            <Input label="Số điện thoại" value={info.phone} onChange={(e) => setInfo({ ...info, phone: e.target.value })} />
            <Button type="submit" className="w-full" disabled={saving}>
              {saving ? "Đang lưu..." : "Lưu và tiếp tục"}
            </Button>
          </form>
        )}

        {step === 4 && (
          <form className="space-y-4" onSubmit={handleCourse}>
            <h2 className="text-lg font-bold">4. Khóa học đầu tiên</h2>
            <Input label="Tên khóa/lớp" required value={course.name} onChange={(e) => setCourse({ ...course, name: e.target.value })} placeholder="Guitar đệm hát cơ bản" />
            <Input label="Học phí (VND/tháng)" type="number" required value={course.tuitionRate} onChange={(e) => setCourse({ ...course, tuitionRate: Number(e.target.value) })} />
            <Button type="submit" className="w-full" disabled={saving}>
              {saving ? "Đang hoàn tất..." : "Hoàn tất thiết lập"}
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}
