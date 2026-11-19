// Form "Đăng ký học thử" trên landing (F2-04) — public, không login.
// Gửi POST /api/leads (server validate + chống spam theo SĐT). Thành công → cảm ơn.

"use client";

import { useState } from "react";
import { Send, CheckCircle2, Loader2 } from "lucide-react";
import { LEAD_COURSES } from "@/modules/leads/domain";

const INITIAL = { name: "", phone: "", course: "", note: "" };

export default function LandingLeadForm() {
  const [form, setForm] = useState(INITIAL);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSending(true);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; message?: string; error?: string } | null;
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Không gửi được đăng ký. Thử lại hoặc gọi trực tiếp cho chúng tôi.");
      }
      setDone(data.message || "Đã nhận đăng ký! Chúng tôi sẽ liên hệ sớm.");
      setForm(INITIAL);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không gửi được đăng ký. Thử lại sau.");
    } finally {
      setSending(false);
    }
  };

  if (done) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-emerald-100 bg-emerald-50/80 p-8 text-center dark:border-emerald-950 dark:bg-emerald-950/20">
        <CheckCircle2 className="h-10 w-10 text-emerald-500" />
        <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">{done}</p>
        <button
          type="button"
          onClick={() => setDone(null)}
          className="text-xs font-semibold text-emerald-600 underline underline-offset-2 dark:text-emerald-400"
        >
          Đăng ký cho người khác
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5">
      {error && (
        <p className="rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-600 dark:border-red-950 dark:bg-red-950/20 dark:text-red-400">
          {error}
        </p>
      )}
      <div>
        <label htmlFor="lead-name" className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">
          Họ và tên *
        </label>
        <input
          id="lead-name"
          type="text"
          required
          maxLength={100}
          placeholder="Nguyễn Văn A"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          className="mt-1 block w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm placeholder-neutral-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20 dark:border-neutral-800 dark:bg-neutral-950 dark:placeholder-neutral-600 dark:focus:border-brand-light dark:focus:bg-neutral-900"
        />
      </div>
      <div>
        <label htmlFor="lead-phone" className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">
          Số điện thoại *
        </label>
        <input
          id="lead-phone"
          type="tel"
          required
          placeholder="0912345678"
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
          className="mt-1 block w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm placeholder-neutral-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20 dark:border-neutral-800 dark:bg-neutral-950 dark:placeholder-neutral-600 dark:focus:border-brand-light dark:focus:bg-neutral-900"
        />
      </div>
      <div>
        <label htmlFor="lead-course" className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">
          Khóa quan tâm *
        </label>
        <select
          id="lead-course"
          required
          value={form.course}
          onChange={(e) => setForm({ ...form, course: e.target.value })}
          className="mt-1 block w-full appearance-none rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20 dark:border-neutral-800 dark:bg-neutral-950 dark:focus:border-brand-light dark:focus:bg-neutral-900"
        >
          <option value="">— Chọn khóa —</option>
          {LEAD_COURSES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="lead-note" className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">
          Ghi chú (không bắt buộc)
        </label>
        <textarea
          id="lead-note"
          rows={2}
          maxLength={500}
          placeholder="VD: muốn học buổi tối, ở gần trung tâm..."
          value={form.note}
          onChange={(e) => setForm({ ...form, note: e.target.value })}
          className="mt-1 block w-full resize-none rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm placeholder-neutral-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20 dark:border-neutral-800 dark:bg-neutral-950 dark:placeholder-neutral-600 dark:focus:border-brand-light dark:focus:bg-neutral-900"
        />
      </div>
      <button
        type="submit"
        disabled={sending}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-brand-dark disabled:pointer-events-none disabled:opacity-60"
      >
        {sending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang gửi...
          </>
        ) : (
          <>
            <Send className="h-4 w-4" />
            Đăng ký học thử miễn phí
          </>
        )}
      </button>
      <p className="text-center text-[11px] leading-relaxed text-neutral-400">
        Buổi học thử đầu tiên hoàn toàn miễn phí. Chúng tôi gọi xác nhận trong giờ mở cửa.
      </p>
    </form>
  );
}
