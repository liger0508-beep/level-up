"use client";

import { useState, useRef, useEffect } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface CleanDropdownOption {
  value: string;
  label: string;
}

interface CleanDropdownProps {
  value: string;
  onChange: (value: string) => void;
  options: CleanDropdownOption[];
  buttonClassName?: string;
  menuClassName?: string;
  fullWidth?: boolean;
}

export function CleanDropdown({
  value,
  onChange,
  options,
  buttonClassName,
  menuClassName,
  fullWidth = false,
}: CleanDropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [open]);

  const selectedLabel =
    options.find((o) => o.value === value)?.label ?? options[0]?.label ?? "";

  return (
    <div
      ref={containerRef}
      className={cn("relative", fullWidth ? "w-full" : "inline-block")}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "cursor-pointer text-left transition-colors",
          fullWidth && "w-full",
          buttonClassName
        )}
      >
        <span className="truncate block">{selectedLabel}</span>
      </button>

      {open && (
        <div
          className={cn(
            "absolute top-full left-0 mt-1.5 z-50 min-w-full w-max max-w-[90vw] rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg py-1.5 overflow-hidden",
            menuClassName
          )}
        >
          <div className="max-h-60 overflow-y-auto">
            {options.map((opt) => {
              const selected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={cn(
                    "w-full flex items-center justify-between gap-3 px-3.5 py-2 text-sm text-left transition-colors cursor-pointer",
                    selected
                      ? "bg-brand-navy/10 text-brand-navy dark:bg-brand-navy/30 dark:text-white font-bold"
                      : "text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  )}
                >
                  <span className="truncate">{opt.label}</span>
                  {selected && <Check size={14} className="shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
