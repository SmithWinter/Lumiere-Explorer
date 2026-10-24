"use client";

import {
  CaretDown,
  CheckCircle,
  GearSix,
  UsersThree,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";

import type { WikiUser } from "@/lib/wiki-types";

const roleOptions: Array<{ value: WikiUser["role"]; label: string }> = [
  { value: "member", label: "Thành viên" },
  { value: "admin", label: "Quản trị" },
];

type RoleSelectProps = {
  value: WikiUser["role"];
  onChange: (value: WikiUser["role"]) => void;
  disabled?: boolean;
  ariaLabel?: string;
  title?: string;
};

export function RoleSelect({ value, onChange, disabled, ariaLabel = "Chọn vai trò", title }: RoleSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selectedRole = roleOptions.find((option) => option.value === value) ?? roleOptions[0];

  // Disabling the select closes its menu, so it does not reopen by itself once enabled again.
  if (disabled && open) {
    setOpen(false);
  }

  useEffect(() => {
    if (disabled || !open) {
      return undefined;
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [disabled, open]);

  return (
    <div className="wiki-role-select" ref={rootRef}>
      <button
        className="wiki-role-select-trigger"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        title={title}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
      >
        {value === "admin" ? <GearSix size={24} weight="duotone" /> : <UsersThree size={24} weight="duotone" />}
        <span className="wiki-role-select-copy">
          <strong>{selectedRole.label}</strong>
        </span>
        {disabled ? null : <CaretDown className={`wiki-role-select-caret${open ? " is-open" : ""}`} size={17} weight="bold" />}
      </button>
      {open ? (
        <div className="wiki-role-select-menu" role="listbox" aria-label="Chọn vai trò">
          {roleOptions.map((option) => (
            <button
              className={`wiki-role-select-option${option.value === value ? " is-selected" : ""}`}
              key={option.value}
              type="button"
              role="option"
              aria-selected={option.value === value}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
              }}
            >
              {option.value === "admin" ? <GearSix size={24} weight="duotone" /> : <UsersThree size={24} weight="duotone" />}
              <span className="wiki-role-select-copy">
                <strong>{option.label}</strong>
              </span>
              {option.value === value ? <CheckCircle size={18} weight="fill" /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
