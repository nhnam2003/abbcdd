// DayPicker: chọn thứ trong tuần dạng chip (T2..CN), thay dropdown native
// ở form tạo lớp / lịch rảnh GV — bấm nhanh hơn, không vỡ mobile.

"use client";

export const WEEK_DAYS = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ Nhật"] as const;

const SHORT: Record<string, string> = {
  "Thứ 2": "T2",
  "Thứ 3": "T3",
  "Thứ 4": "T4",
  "Thứ 5": "T5",
  "Thứ 6": "T6",
  "Thứ 7": "T7",
  "Chủ Nhật": "CN",
};

interface DayPickerProps {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  days?: readonly string[];
}

export default function DayPicker({ label, value, onChange, days = WEEK_DAYS }: DayPickerProps) {
  return (
    <div>
      {label && (
        <span className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">{label}</span>
      )}
      <div className="mt-1 flex flex-wrap gap-1.5" role="radiogroup" aria-label={label ?? "Ngày trong tuần"}>
        {days.map((d) => {
          const active = value === d;
          return (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={active}
              title={d}
              onClick={() => onChange(d)}
              className={`min-w-10 flex-1 rounded-xl border px-2 py-2.5 text-xs font-bold transition-all active:scale-95 sm:flex-none sm:px-3 ${
                active
                  ? "border-brand bg-brand text-white shadow-sm"
                  : "border-neutral-200 bg-neutral-50 text-neutral-500 hover:border-brand/50 hover:text-neutral-900 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-400 dark:hover:text-white"
              }`}
            >
              {SHORT[d] ?? d}
            </button>
          );
        })}
      </div>
    </div>
  );
}
