"use client";

import { useState } from "react";
import ProtectedRoute from "@/components/protected-route";
import { useAuth } from "@/context/auth-context";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import Input from "@/components/ui/input";
import Loading from "@/components/ui/loading";
import { useToast } from "@/components/ui/toast";
import { identityUpdateOrg } from "@/modules/identity/container";
import { uploadOrgAsset } from "@/shared/infra/storage/supabase-upload";

function SettingsInner() {
  const toast = useToast();
  const { user, org, refreshOrg } = useAuth();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: org?.name ?? "",
    address: org?.address ?? "",
    phone: org?.phone ?? "",
    bankBin: org?.bankBin ?? "",
    accountNumber: org?.accountNumber ?? "",
    accountName: org?.accountName ?? "",
  });
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);

  if (!user?.orgId) return <Loading />;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user.orgId) return;
    setSaving(true);
    try {
      const patch: Record<string, string> = {
        name: form.name.trim(),
        address: form.address.trim(),
        phone: form.phone.trim(),
        bankBin: form.bankBin.trim(),
        accountNumber: form.accountNumber.trim(),
        accountName: form.accountName.trim(),
      };
      if (logoFile) {
        patch.logoUrl = await uploadOrgAsset(user.orgId, "logo", logoFile);
      }
      if (bannerFile) {
        patch.bannerUrl = await uploadOrgAsset(user.orgId, "banner", bannerFile);
      }
      await identityUpdateOrg(user.orgId, patch);
      await refreshOrg();
      toast.success("Đã lưu cài đặt quán.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không lưu được cài đặt.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-1">
        <h2 className="text-lg font-bold">Cài đặt quán</h2>
        <p className="text-xs text-neutral-500">Thông tin hiển thị trên biên lai + tài khoản nhận QR VietQR.</p>
      </div>
      <Card className="p-6">
        <form className="space-y-4" onSubmit={handleSave}>
          <Input label="Tên quán" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Địa chỉ" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            <Input label="Số điện thoại" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input label="Mã ngân hàng (BIN)" placeholder="970422" value={form.bankBin} onChange={(e) => setForm({ ...form, bankBin: e.target.value })} />
            <Input label="Số tài khoản" value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} />
            <Input label="Tên chủ TK" value={form.accountName} onChange={(e) => setForm({ ...form, accountName: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">Đổi logo (Supabase)</label>
              {org?.logoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={org.logoUrl} alt="Logo hiện tại" className="mt-2 h-12 w-12 rounded-lg object-contain" />
              )}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setLogoFile(e.target.files?.[0] ?? null)} className="mt-1 block w-full text-xs" />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">Đổi banner (Supabase)</label>
              {org?.bannerUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={org.bannerUrl} alt="Banner hiện tại" className="mt-2 h-12 w-full rounded-lg object-cover" />
              )}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setBannerFile(e.target.files?.[0] ?? null)} className="mt-1 block w-full text-xs" />
            </div>
          </div>
          <div className="flex justify-end pt-2">
            <Button type="submit" disabled={saving}>
              {saving ? "Đang lưu..." : "Lưu cài đặt"}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <ProtectedRoute allowedRoles={["owner", "admin"]}>
      <SettingsInner />
    </ProtectedRoute>
  );
}
