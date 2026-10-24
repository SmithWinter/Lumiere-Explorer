"use client";

import { CaretDown, CheckCircle, FolderOpen, MagnifyingGlass } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";

export type CategorySelectOption = {
  value: string;
  label: string;
  pathLabel?: string;
};

type CategorySelectProps = {
  value: string;
  options: CategorySelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  placeholder?: string;
  disabled?: boolean;
  searchable?: boolean;
};

export function CategorySelect({
  value,
  options,
  onChange,
  ariaLabel,
  placeholder = "Chọn thư mục",
  disabled = false,
  searchable = false,
}: CategorySelectProps) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const selectedOption = options.find((option) => option.value === value);
  const normalizedSearchQuery = searchQuery.trim().toLocaleLowerCase("vi");
  const visibleOptions = normalizedSearchQuery
    ? options.filter((option) => `${option.label} ${option.pathLabel ?? ""}`.toLocaleLowerCase("vi").includes(normalizedSearchQuery))
    : options;

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
        setSearchQuery("");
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
  }, [open]);

  return (
    <div className="wiki-category-select" ref={rootRef}>
      <button
        className="wiki-category-select-trigger"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => {
          setOpen((current) => {
            if (current) {
              setSearchQuery("");
            }
            return !current;
          });
        }}
      >
        <FolderOpen size={22} weight="duotone" />
        <span className="wiki-category-select-copy">
          <strong>{selectedOption?.label ?? placeholder}</strong>
          {selectedOption?.pathLabel ? <small>{selectedOption.pathLabel}</small> : null}
        </span>
        <CaretDown className={`wiki-category-select-caret${open ? " is-open" : ""}`} size={19} weight="bold" />
      </button>
      {open ? (
        <div className={`wiki-category-select-menu${searchable ? " is-searchable" : ""}`}>
          {searchable ? (
            <label className="wiki-category-select-search">
              <MagnifyingGlass size={18} weight="duotone" aria-hidden="true" />
              <span className="sr-only">Tìm thư mục</span>
              <input
                autoFocus
                type="search"
                value={searchQuery}
                placeholder="Tìm thư mục..."
                aria-label="Tìm thư mục"
                onChange={(event) => setSearchQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                  }
                  if (event.key === "Escape") {
                    setOpen(false);
                    setSearchQuery("");
                  }
                }}
              />
            </label>
          ) : null}
          <div className="wiki-category-select-options" role="listbox" aria-label={ariaLabel}>
            {visibleOptions.length > 0 ? visibleOptions.map((option) => (
              <button
                className={`wiki-category-select-option${option.value === value ? " is-selected" : ""}`}
                key={option.value || "root"}
                type="button"
                role="option"
                aria-selected={option.value === value}
                onClick={() => {
                  setOpen(false);
                  setSearchQuery("");
                  onChange(option.value);
                }}
              >
                <FolderOpen size={22} weight="duotone" />
                <span className="wiki-category-select-copy">
                  <strong>{option.label}</strong>
                  {option.pathLabel ? <small>{option.pathLabel}</small> : null}
                </span>
                {option.value === value ? <CheckCircle size={19} weight="fill" /> : null}
              </button>
            )) : <p className="wiki-category-select-empty">Không tìm thấy thư mục.</p>}
          </div>
        </div>
      ) : null}
    </div>
  );
}
