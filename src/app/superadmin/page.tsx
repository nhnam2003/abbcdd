"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/context/auth-context";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Loading from "@/components/ui/loading";
import { apiFetch } from "@/lib/api-client";

interface Org {
  id: string;
  name: string;
  active: boolean;
  setupCompleted: boolean;
  ownerUid?: string;
  plan?: string;
  members?: number;
}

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

// Console quản trị tổng — chỉ superadmin (M0-03). Tách khỏi /dashboard.
// Tab Tổ chức: xem có bao nhiêu org + tạo/bật/tắt. Tab Tài khoản: cấp + thu hồi theo org.
export default function SuperadminPage() {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<"orgs" | "accounts">("orgs");
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [listLoading, setListLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [orgName, setOrgName] = useState("");
  const [creating, setCreating] = useState(false);

  const [accOrgId, setAccOrgId] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [form, setForm] = useState({ email: "", password: "", name: "", role: "owner" });
  const [provisioning, setProvisioning] = useState(false);

  const loadOrgs = async () => {
    const data = (await apiFetch("/orgs")) as { orgs: Org[]; totalUsers: number };
    setOrgs(data.orgs);
    setTotalUsers(data.totalUsers);
  };

  const loadMembers = async (orgId: string) => {
    if (!orgId) {
      setMembers([]);
      return;
    }
    setMembersLoading(true);
    try {
      const data = (await apiFetch(`/members?orgId=${orgId}`)) as { members: Member[] };
      setMembers(data.members);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được danh sách.");
    } finally {
      setMembersLoading(false);
    }
  };

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [user, loading, router]);

  useEffect(() => {
    if (!user || user.role !== "superadmin") return;
    (async () => {
      try {
        await loadOrgs();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Không tải được danh sách.");
      } finally {
        setListLoading(false);
      }
    })();
  }, [user]);

  if (loading) return <Loading />;
  if (!user) return null;
  if (user.role !== "superadmin") {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center">
        <Card className="max-w-md p-8">
          <h2 className="text-xl font-semibold">Truy cập bị từ chối</h2>
          <p className="mt-2 text-sm text-neutral-500">Chỉ quản trị tổng mới vào được trang này.</p>
          <Link href="/" className="mt-6 inline-block font-medium text-neutral-500">← Về trang chủ</Link>
        </Card>
      </div>
    );
  }

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const data = (await apiFetch("/orgs", {
        method: "POST",
        body: JSON.stringify({ name: orgName }),
      })) as { orgId: string };
      setOrgName("");
      await loadOrgs();
      setAccOrgId(data.orgId);
      await loadMembers(data.orgId);
      setTab("accounts");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tạo được tổ chức.");
    } finally {
      setCreating(false);
    }
  };

  const handleProvision = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setProvisioning(true);
    try {
      await apiFetch("/members", {
        method: "POST",
        body: JSON.stringify({
          email: form.email,
          password: form.password,
          displayName: form.name,
          role: form.role,
          orgId: accOrgId,
        }),
      });
      setInfo(`Đã tạo ${form.email} (${roleLabels[form.role]}). Báo họ đăng nhập và đổi mật khẩu ngay.`);
      setForm({ email: "", password: "", name: "", role: "owner" });
      await loadMembers(accOrgId);
      await loadOrgs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tạo được tài khoản.");
    } finally {
      setProvisioning(false);
    }
  };

  const handleToggleActive = async (org: Org) => {
    try {
      await apiFetch(`/orgs/${org.id}`, {
        method: "PATCH",
        body: JSON.stringify({ active: !org.active }),
      });
      await loadOrgs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không đổi được trạng thái.");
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

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Quản trị tổng</h1>
          <p className="mt-1 text-sm text-neutral-500">Quản lý mọi tổ chức + cấp tài khoản. Không đọc data nghiệp vụ trong org.</p>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/" className="text-xs font-medium text-neutral-500">← Trang chủ</Link>
          <Button variant="outline" size="sm" onClick={() => logout()}>Đăng xuất</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Tổ chức</p>
          <p className="mt-2 text-lg font-bold">{orgs.length}</p>
        </Card>
        <Card className="p-5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Đang hoạt động</p>
          <p className="mt-2 text-lg font-bold text-emerald-600">{orgs.filter((o) => o.active).length}</p>
        </Card>
        <Card className="p-5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Tài khoản</p>
          <p className="mt-2 text-lg font-bold">{totalUsers}</p>
        </Card>
      </div>

      {error && (
        <p className="rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-600">{error}</p>
      )}
      {info && (
        <p className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-xs text-emerald-700">{info}</p>
      )}

      <div className="flex gap-6 border-b border-neutral-200/50 dark:border-neutral-800/50">
        {(["orgs", "accounts"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`border-b-2 pb-3 text-xs font-semibold transition-all ${tab === t
                ? "border-brand text-brand-dark dark:border-brand-light dark:text-brand-light"
                : "border-transparent text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
              }`}
          >
            {t === "orgs" ? "Tổ chức" : "Cấp tài khoản"}
          </button>
        ))}
      </div>

      {tab === "orgs" ? (
        <div className="space-y-6">
          <Card className="p-6">
            <h2 className="text-base font-semibold">Tạo tổ chức mới</h2>
            <form onSubmit={handleCreateOrg} className="mt-3 flex flex-col gap-3 sm:flex-row">
              <div className="flex-1">
                <Input label="Tên quán" required placeholder="Guitar Quận 7" value={orgName} onChange={(e) => setOrgName(e.target.value)} />
              </div>
              <div className="flex items-end">
                <Button type="submit" disabled={creating || !orgName.trim()}>
                  {creating ? "Đang tạo..." : "Tạo tổ chức"}
                </Button>
              </div>
            </form>
          </Card>

          <Card className="p-6">
            <h2 className="text-base font-semibold">Danh sách tổ chức ({orgs.length})</h2>
            {listLoading ? (
              <Loading className="h-[20vh]" />
            ) : orgs.length > 0 ? (
              <div className="mt-3 space-y-2">
                {orgs.map((o) => (
                  <div key={o.id} className="flex flex-col gap-2 rounded-xl border border-neutral-200 p-3 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800">
                    <div>
                      <p className="font-bold">{o.name} {!o.active && <span className="text-rose-500">(đã tắt)</span>}</p>
                      <p className="font-mono text-[10px] text-neutral-400">
                        {o.id} · {o.members ?? 0} tài khoản · setup: {o.setupCompleted ? "xong" : "chưa"}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => { setAccOrgId(o.id); loadMembers(o.id); setTab("accounts"); }}>
                        Tài khoản
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => handleToggleActive(o)}>
                        {o.active ? "Tắt org" : "Bật org"}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs text-neutral-400">Chưa có tổ chức nào.</p>
            )}
          </Card>
        </div>
      ) : (
        <div className="space-y-6">
          <Card className="p-6">
            <h2 className="text-base font-semibold">Cấp tài khoản cho tổ chức</h2>
            <form onSubmit={handleProvision} className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select label="Tổ chức" value={accOrgId} onChange={(e) => { setAccOrgId(e.target.value); loadMembers(e.target.value); }}>
                <option value="">— Chọn —</option>
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </Select>
              <Select label="Vai trò" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="owner">Chủ quán</option>
                <option value="admin">Quản trị</option>
                <option value="teacher">Giáo viên</option>
                <option value="student">Học viên</option>
              </Select>
              <Input label="Tên hiển thị" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Nguyễn Văn A" />
              <Input label="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="chuquan@example.com" />
              <Input label="Mật khẩu tạm (≥6 ký tự)" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Báo đổi ngay" />
              <div className="sm:col-span-2">
                <Button type="submit" disabled={provisioning || !accOrgId}>
                  {provisioning ? "Đang tạo..." : "Cấp tài khoản"}
                </Button>
              </div>
            </form>
          </Card>

          <Card className="p-6">
            <h2 className="text-base font-semibold">Tài khoản trong org ({members.length})</h2>
            {membersLoading ? (
              <Loading className="h-[20vh]" />
            ) : members.length > 0 ? (
              <div className="mt-3 space-y-2">
                {members.map((m) => (
                  <div key={m.uid} className="flex flex-col gap-2 rounded-xl border border-neutral-200 p-3 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800">
                    <div>
                      <p className="font-bold">{m.displayName || m.email} {m.disabled && <span className="text-rose-500">(đã khóa)</span>}</p>
                      <p className="text-neutral-400">{m.email} · {roleLabels[m.role ?? ""] ?? m.role}</p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => handleToggleDisabled(m)}>
                      {m.disabled ? "Mở khóa" : "Khóa"}
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs text-neutral-400">Chọn tổ chức để xem tài khoản.</p>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
