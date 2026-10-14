// TimePicker custom: nút hiển thị HH:MM + panel chọn giờ/phút (phút bước 5).
// Thay <input type="time"> native (xấu + vỡ dark-mode trên mobile).

"use client";

import { useEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";
import { MINUTE_STEPS, parseTime, toTime } from "./date-utils";

interface TimePickerProps {
  label?: string;
  value: string; // "HH:MM"
  onChange: (v: string) => void;
  required?: boolean;
  disabled?: boolean;
}

const COL =
  "max-h-48 w-full snap-y snap-mandatory overflow-y-auto overscroll-contain py-1";

export default function TimePicker({ label, value, onChange, required, disabled }: TimePickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const parsed = parseTime(value) ?? { h: 18, m: 0 };
  const [h, setH] = useState(parsed.h);
  const [m, setM] = useState(parsed.m);
  // Đồng bộ khi value đổi từ ngoài (pattern adjust-state-during-render).
  const [synced, setSynced] = useState(value);
  if (value !== synced) {
    setSynced(value);
    const p = parseTime(value);
    if (p) {
      setH(p.h);
      setM(p.m);
    }
  }

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open ]);

  const confirm = () => {
    onChange(toTime(h, m));
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative">
      {label && (
        <span className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">
          {label}
          {required && <span className="text-red-500"> *</span>}
        </span>
      )}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className="mt-1 flex w-full items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-base text-neutral-900 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:opacity-50 sm:text-xs dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-brand-light dark:focus:bg-neutral-900 dark:focus:ring-brand-light/20"
      >
        <span className="font-semibold tabular-nums">{value || "--:--"}</span>
        <Clock className="h-4 w-4 shrink-0 text-neutral-400" />
      </button>
      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1 rounded-xl border border-neutral-200 bg-white p-3 shadow-xl sm:right-auto sm:w-56 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <p className="mb-1 text-center text-[10px] font-bold uppercase text-neutral-400">Giờ</p>
              <div className={COL}>
                {Array.from({ length: 24 }, (_, i) => i).map((hh) => (
                  <button
                    key={hh}
                    type="button"
                    onClick={() => setH(hh)}
                    className={`block w-full snap-start rounded-lg px-2 py-1.5 text-center text-xs tabular-nums transition-colors ${
                      h === hh
                        ? "bg-brand font-bold text-white"
                        : "text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                    }`}
                  >
                    {String(hh).padStart(2, "0")}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1 text-center text-[10px] font-bold uppercase text-neutral-400">Phút</p>
              <div className={COL}>
                {MINUTE_STEPS.map((mm) => (
                  <button
                    key={mm}
                    type="button"
                    onClick={() => setM(mm)}
                    className={`block w-full snap-start rounded-lg px-2 py-1.5 text-center text-xs tabular-nums transition-colors ${
                      m === mm
                        ? "bg-brand font-bold text-white"
                        : "text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                    }`}
                  >
                    {String(mm).padStart(2, "0")}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-2 flex justify-end gap-2 border-t border-neutral-100 pt-2 dark:border-neutral-800">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg px-3 py-1.5 text-xs font-semibold text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={confirm}
              className="rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-dark"
            >
              Xong ({toTime(h, m)})
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
