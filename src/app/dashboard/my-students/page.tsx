// Trang học viên của tôi (F2-02+): GV xem acc HV các lớp mình dạy và cấp/thu hồi
// quyền "tự quản lý phí" cho HV người lớn (tự đóng phí, nộp bill, xin nghỉ như PH).
"use client";

import { useEffect, useState } from "react";
import { useToast } from "@/components/ui/toast";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import Badge from "@/components/ui/badge";
import EmptyState from "@/components/ui/empty-state";
import { CardSkeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";

interface StudentAccount {
  uid: string;
  email: string | null;
  displayName: string | null;
  linkedStudentIds: string[];
  canSelfPay: boolean;
  classNames: string[];
}

export default function MyStudentsPage() {
  const toast = useToast();
  const [list, setList] = useState<StudentAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const reload = async () => {
    const d = (await apiFetch("/api/members/students")) as { accounts: StudentAccount[] };
    setList(d.accounts);
  };

  useEffect(() => {
    (async () => {
      try {
        await reload();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Không tải được danh sách.");
      } finally {
        setLoading(false);
      }
    })();
  }, [toast]);

  const toggle = async (a: StudentAccount) => {
    setBusy(a.uid);
    try {
      await apiFetch("/api/members/students", {
        method: "POST",
        body: JSON.stringify({ uid: a.uid, canSelfPay: !a.canSelfPay }),
      });
      setList((prev) => prev.map((x) => (x.uid === a.uid ? { ...x, canSelfPay: !x.canSelfPay } : x)));
      toast.success(
        !a.canSelfPay
          ? `Đã cho ${a.displayName || a.email} tự quản lý phí (như phụ huynh).`
          : `Đã thu hồi quyền tự quản lý của ${a.displayName || a.email}.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không đổi được quyền.");
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <CardSkeleton />;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-lg font-bold text-neutral-900 dark:text-white">Học viên của tôi</h2>
        <p className="text-xs text-neutral-500">
          HV người lớn cần tự đóng phí/xin nghỉ thì bật quyền. HV nhỏ giữ nguyên (PH quản).
        </p>
      </div>
      {list.length === 0 ? (
        <EmptyState message="Chưa có tài khoản học viên nào trong lớp bạn dạy." />
      ) : (
        <div className="space-y-2">
          {list.map((a) => (
            <Card key={a.uid} className="p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-bold">{a.displayName || a.email}</p>
                  <p className="mt-0.5 text-[11px] text-neutral-400">
                    {a.email} {a.classNames.length > 0 ? `· ${a.classNames.join(", ")}` : "· chưa xếp lớp"}
                  </p>
                  <div className="mt-1.5">
                    <Badge variant={a.canSelfPay ? "emerald" : "neutral"}>
                      {a.canSelfPay ? "Tự quản lý phí" : "PH quản"}
                    </Badge>
                  </div>
                </div>
                <Button
                  variant={a.canSelfPay ? "outline" : "primary"}
                  size="sm"
                  disabled={busy === a.uid}
                  onClick={() => toggle(a)}
                  className="shrink-0"
                >
                  {busy === a.uid ? "Đang lưu..." : a.canSelfPay ? "Thu hồi quyền" : "Cấp quyền tự quản"}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
