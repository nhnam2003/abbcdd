// DatePicker custom: nút hiển thị dd/mm/yyyy + panel lịch tháng tiếng Việt.
// Thay <input type="date"> native (icon xấu + vỡ dark-mode). Value ra/vào ISO.

"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import {
  VN_MONTHS,
  VN_WEEKDAYS,
  formatDisplay,
  monthGrid,
  parseISODate,
  toISO,
} from "./date-utils";

interface DatePickerProps {
  label?: string;
  value: string; // "YYYY-MM-DD" hoặc ""
  onChange: (v: string) => void;
  required?: boolean;
  disabled?: boolean;
  min?: string;
  max?: string;
}

export default function DatePicker({ label, value, onChange, required, disabled, min, max }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const init = parseISODate(value);
  const now = new Date();
  const [viewY, setViewY] = useState(init?.y ?? now.getFullYear());
  const [viewM, setViewM] = useState((init?.m ?? now.getMonth() + 1) - 1);
  // Đồng bộ khung tháng khi value đổi từ ngoài (pattern adjust-state-during-render).
  const [synced, setSynced] = useState(value);
  if (value !== synced) {
    setSynced(value);
    const p = parseISODate(value);
    if (p) {
      setViewY(p.y);
      setViewM(p.m - 1);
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

  const shift = (n: number) => {
    const d = new Date(viewY, viewM + n, 1);
    setViewY(d.getFullYear());
    setViewM(d.getMonth());
  };

  const pick = (day: number) => {
    onChange(toISO({ y: viewY, m: viewM + 1, d: day }));
    setOpen(false);
  };

  const grid = monthGrid(viewY, viewM);
  const selected = parseISODate(value);
  const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const blocked = (day: number) => {
    const iso = toISO({ y: viewY, m: viewM + 1, d: day });
    if (min && iso < min) return true;
    if (max && iso > max) return true;
    return false;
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
        <span className={`font-semibold tabular-nums ${value ? "" : "text-neutral-400"}`}>
          {value ? formatDisplay(value) : "dd/mm/yyyy"}
        </span>
        <CalendarDays className="h-4 w-4 shrink-0 text-neutral-400" />
      </button>
      {open && (
        <div className="absolute left-0 z-50 mt-1 w-64 rounded-xl border border-neutral-200 bg-white p-3 shadow-xl dark:border-neutral-800 dark:bg-neutral-900">
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              aria-label="Tháng trước"
              onClick={() => shift(-1)}
              className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <p className="text-xs font-bold">
              {VN_MONTHS[viewM]} {viewY}
            </p>
            <button
              type="button"
              aria-label="Tháng sau"
              onClick={() => shift(1)}
              className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {VN_WEEKDAYS.map((d) => (
              <p key={d} className="py-1 text-center text-[10px] font-bold text-neutral-400">
                {d}
              </p>
            ))}
            {grid.flat().map((day, i) => {
              if (day === null) return <span key={i} />;
              const iso = toISO({ y: viewY, m: viewM + 1, d: day });
              const isSel = selected?.y === viewY && selected?.m === viewM + 1 && selected?.d === day;
              const isToday = iso === todayISO;
              const off = blocked(day);
              return (
                <button
                  key={i}
                  type="button"
                  disabled={off}
                  onClick={() => pick(day)}
                  className={`rounded-lg py-1.5 text-center text-xs tabular-nums transition-colors disabled:opacity-25 ${
                    isSel
                      ? "bg-brand font-bold text-white"
                      : isToday
                        ? "font-bold text-brand-dark ring-1 ring-inset ring-brand dark:text-brand-light"
                        : "text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
