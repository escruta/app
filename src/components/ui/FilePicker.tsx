import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { useEffect, useRef, useState } from "react";

import { UploadIcon, FileIcon, CheckIcon } from "@/components/icons";
import { isDesktop } from "@/lib/desktop";
import { cn } from "@/lib/utils";

type FilePickerProps = {
  id: string;
  label?: string;
  onChange: (file: File | null) => void;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  accept?: string;
  multiple?: boolean;
  value?: File | null;
};

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  csv: "text/csv",
  html: "text/html",
  htm: "text/html",
};

function inferMimeType(fileName: string): string {
  const ext = fileName.split(".").pop()?.toLowerCase();
  return ext ? (MIME_BY_EXTENSION[ext] ?? "") : "";
}

function toCssCoords(position: { x: number; y: number }): { x: number; y: number } {
  const dpr = window.devicePixelRatio || 1;
  const isWindows = /win/i.test(navigator.platform || navigator.userAgent);
  if (isWindows && dpr !== 1) {
    return { x: position.x / dpr, y: position.y / dpr };
  }
  if (dpr > 1 && (position.x > window.innerWidth || position.y > window.innerHeight)) {
    return { x: position.x / dpr, y: position.y / dpr };
  }
  return position;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function FilePicker({
  id,
  label,
  onChange,
  className,
  placeholder = "Choose a file...",
  disabled = false,
  accept,
  multiple = false,
  value,
}: FilePickerProps) {
  const [dragOver, setDragOver] = useState(false);
  const dropzoneRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!isDesktop) return;

    const isOverDropzone = (position: { x: number; y: number }): boolean => {
      const el = dropzoneRef.current;
      if (!el) return false;
      const { x, y } = toCssCoords(position);
      const rect = el.getBoundingClientRect();
      if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) {
        return false;
      }
      const topEl = document.elementFromPoint(x, y);
      return topEl ? el.contains(topEl) : true;
    };

    let unlisten: (() => void) | undefined;
    let disposed = false;

    void getCurrentWebview()
      .onDragDropEvent(async (event) => {
        if (disposed) return;

        if (event.payload.type === "enter" || event.payload.type === "over") {
          setDragOver(!disabled && isOverDropzone(event.payload.position));
        } else if (event.payload.type === "leave") {
          setDragOver(false);
        } else if (event.payload.type === "drop") {
          setDragOver(false);
          if (disabled || !isOverDropzone(event.payload.position)) return;
          const filePath = event.payload.paths[0];
          if (!filePath) return;

          try {
            const bytes = await invoke<ArrayBuffer>("read_dropped_file", { path: filePath });
            if (disposed) return;
            const fileName = filePath.split(/[/\\]/).pop() || "file";
            const file = new File([bytes], fileName, { type: inferMimeType(fileName) });
            onChangeRef.current(file);
          } catch (error) {
            console.error("Error reading dropped file:", error);
          }
        }
      })
      .then((removeListener) => {
        if (disposed) {
          removeListener();
        } else {
          unlisten = removeListener;
        }
      })
      .catch(() => {});

    return () => {
      disposed = true;
      setDragOver(false);
      unlisten?.();
    };
  }, [disabled]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      onChange(files[0]);
    } else {
      onChange(null);
    }
    e.target.value = "";
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled) {
      setDragOver(true);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = disabled ? "none" : "copy";
    if (!disabled) {
      setDragOver(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const next = e.relatedTarget as Node | null;
    if (next && e.currentTarget.contains(next)) return;
    setDragOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);

    if (disabled) return;

    const file =
      e.dataTransfer.files?.[0] ??
      Array.from(e.dataTransfer.items ?? [])
        .find((item) => item.kind === "file")
        ?.getAsFile() ??
      null;
    if (file) {
      onChange(file);
    }
  };

  const handleOpenPicker = () => {
    if (!disabled) {
      inputRef.current?.click();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      inputRef.current?.click();
    }
  };

  const dropzoneClassName = cn(
    "relative w-full rounded-xs border transition-[background-color,border-color,box-shadow] duration-150",
    "border-gray-300 bg-gray-50/60 dark:border-gray-700 dark:bg-gray-900/60",
    "focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/20 focus-visible:outline-none dark:focus-visible:border-blue-400 dark:focus-visible:ring-blue-400/20",
    !disabled &&
      "cursor-pointer hover:border-blue-400 hover:bg-blue-50/40 dark:hover:border-blue-500 dark:hover:bg-gray-800/60",
    !value && "border-dashed",
    Boolean(value) &&
      "border-solid border-blue-500 bg-blue-50/40 dark:border-blue-400 dark:bg-blue-950/20",
    dragOver &&
      "border-blue-500 bg-blue-50/80 ring-2 ring-blue-500/20 dark:border-blue-400 dark:bg-blue-950/30 dark:ring-blue-400/20",
    disabled && "cursor-not-allowed opacity-50",
    className,
  );

  return (
    <div className={cn(label && "mb-4")}>
      {label && (
        <label
          className="mb-1.5 block text-sm font-medium text-gray-700 select-none dark:text-gray-300"
          htmlFor={id}
        >
          {label}
        </label>
      )}

      <div
        ref={dropzoneRef}
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled || undefined}
        className={dropzoneClassName}
        onClick={handleOpenPicker}
        onKeyDown={handleKeyDown}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <input
          ref={inputRef}
          type="file"
          id={id}
          onChange={handleFileChange}
          className="hidden"
          disabled={disabled}
          accept={accept}
          multiple={multiple}
          tabIndex={-1}
        />

        <div className="pointer-events-none flex h-full min-h-48 flex-col items-center justify-center p-10 text-center select-none">
          <div className="relative mb-3">
            {value ? (
              <div className="relative inline-flex">
                <FileIcon aria-hidden="true" className="size-10 text-blue-500 dark:text-blue-400" />
                <div className="absolute -right-1 -bottom-1 rounded-full border border-gray-200 bg-white p-0.5 shadow-xs dark:border-gray-700 dark:bg-gray-900">
                  <CheckIcon
                    aria-hidden="true"
                    className="size-3.5 text-green-600 dark:text-green-400"
                  />
                </div>
              </div>
            ) : (
              <UploadIcon
                aria-hidden="true"
                className="mx-auto size-10 text-gray-400 dark:text-gray-500"
              />
            )}
          </div>

          {value ? (
            <div className="text-sm">
              <div className="max-w-64 truncate font-semibold text-gray-900 dark:text-gray-100">
                {value.name}
              </div>
              <div className="mt-1 text-xs text-gray-500 tabular-nums dark:text-gray-400">
                {formatFileSize(value.size)}
              </div>
            </div>
          ) : (
            <div className="text-sm">
              <div className="font-medium text-gray-900 dark:text-gray-100">
                Click to upload or drag and drop
              </div>
              <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">{placeholder}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
