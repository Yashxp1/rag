"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, X } from "lucide-react";

export function Brand() {
  return (
    <span className="brand">
      <svg
        width="33"
        height="33"
        viewBox="0 0 36 36"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M2 9l9 4v19l-9-5zM13 13l10-6v19l-10 6zM25 6l9-5v19l-9 5z" />
      </svg>
      Folio
    </span>
  );
}

export function CopyButton({
  value,
  label = "Copy",
}: {
  value: string;
  label?: string;
}) {
  const [status, set] = useState("");
  return (
    <button
      type="button"
      className="icon"
      title={status || label}
      aria-label={status || label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          set("Copied");
        } catch {
          set("Select text to copy");
        }
        setTimeout(() => set(""), 1700);
      }}
    >
      {status === "Copied" ? <Check /> : <Copy />}
      {status && <small role="status">{status}</small>}
    </button>
  );
}

export function Modal({
  title,
  close,
  children,
  wide,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={wide ? "wide" : ""}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="modalBody">
        <div className="row">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
