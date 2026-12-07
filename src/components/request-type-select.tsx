"use client";

import { Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function RequestTypeSelect({ value, options, onChange }: {
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    selected.current?.focus();
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div ref={root} className="tag-picker request-type-picker"
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) { event.preventDefault(); close(); }
      }}>
      <span id="request-type-label">Veranstaltungsart</span>
      <button ref={trigger} type="button" className="request-type-trigger"
        aria-labelledby="request-type-label request-type-value" aria-expanded={open}
        aria-controls={open ? "request-type-options" : undefined} onClick={() => setOpen(!open)}>
        <span id="request-type-value">{value || "Bitte auswählen"}</span><ChevronDown size={16} aria-hidden="true" />
      </button>
      {open ? <div id="request-type-options" className="tag-picker-menu request-type-options" role="group" aria-labelledby="request-type-label">
        {options.map((option, index) => (
          <button key={option} type="button" className="tag-option" aria-pressed={option === value}
            ref={option === value || (!value && index === 0) ? selected : undefined}
            onClick={() => { onChange(option); close(); }}>
            <span>{option}</span>{option === value ? <Check size={16} aria-hidden="true" /> : null}
          </button>
        ))}
      </div> : null}
    </div>
  );
}
