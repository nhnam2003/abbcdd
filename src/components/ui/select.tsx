import type { ReactNode, SelectHTMLAttributes } from "react";
import { ChevronDown } from "lucide-react";

interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  label?: string;
  size?: "sm" | "md";
  children: ReactNode;
}

const sizes = {
  sm: "px-3.5 py-2.5 text-base sm:text-xs",
  md: "px-4 py-3 text-base sm:text-sm",
};

export default function Select({ label, size = "sm", className = "", children, ...props }: SelectProps) {
  return (
    <div>
      {label && (
        <label htmlFor={props.id} className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">
          {label}
        </label>
      )}
      <div className="relative mt-1">
        <select
          className={`block w-full appearance-none rounded-xl border border-neutral-200 bg-neutral-50 pr-9 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-800 dark:bg-neutral-950 dark:focus:border-brand-light dark:focus:bg-neutral-900 dark:focus:ring-brand-light/20 ${sizes[size]} ${className}`}
          {...props}
        >
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
      </div>
    </div>
  );
}