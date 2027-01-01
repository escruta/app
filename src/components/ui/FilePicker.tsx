import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { useEffect, useRef, useState } from "react";

import { UploadIcon, FileIcon, CheckIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

import { Spinner } from "./Spinner";

type FilePickerProps = {
  id: string;
  onChange: (file: File | null) => void;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  accept?: string;
  value?: File | null;
  loading?: boolean;
};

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
  onChange,
  className,
  placeholder = "Choose a file...",
  disabled = false,
  accept,
  value,
  loading = false,
}: FilePickerProps) {
  const locked = disabled || loading;
  const [dragOver, setDragOver] = useState(false);
  const dropzoneRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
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
          setDragOver(!locked && isOverDropzone(event.payload.position));
        } else if (event.payload.type === "leave") {
          setDragOver(false);
        } else if (event.payload.type === "drop") {
          setDragOver(false);
          if (locked || !isOverDropzone(event.payload.position)) return;
          const filePath = event.payload.paths[0];
          if (!filePath) return;

          try {
            const bytes = await invoke<ArrayBuffer>("read_dropped_file", { path: filePath });
            if (disposed) return;
            const fileName = filePath.split(/[/\\]/).pop() || "file";
            const file = new File([bytes], fileName);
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
      unlisten?.();
    };
  }, [locked]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      onChange(files[0]);
    } else {
      onChange(null);
    }
    e.target.value = "";
  };

  const handleOpenPicker = () => {
    if (!locked) {
      inputRef.current?.click();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (locked) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      inputRef.current?.click();
    }
  };

  const dropzoneClassName = cn(
    "relative w-full rounded-xs border transition-[background-color,border-color,box-shadow] duration-150",
    "border-gray-300 bg-gray-50/60 dark:border-gray-700 dark:bg-gray-900/60",
    "focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/20 focus-visible:outline-none dark:focus-visible:border-blue-400 dark:focus-visible:ring-blue-400/20",
    !locked &&
      "cursor-pointer hover:border-blue-400 hover:bg-blue-50/40 dark:hover:border-blue-500 dark:hover:bg-gray-800/60",
    !value && "border-dashed",
    Boolean(value) &&
      "border-solid border-blue-500 bg-blue-50/40 dark:border-blue-400 dark:bg-blue-950/20",
    dragOver &&
      "border-blue-500 bg-blue-50/80 ring-2 ring-blue-500/20 dark:border-blue-400 dark:bg-blue-950/30 dark:ring-blue-400/20",
    disabled && "cursor-not-allowed opacity-50",
    loading && "cursor-wait",
    className,
  );

  return (
    <div
      ref={dropzoneRef}
      role="button"
      tabIndex={locked ? -1 : 0}
      aria-disabled={locked || undefined}
      aria-busy={loading || undefined}
      className={dropzoneClassName}
      onClick={handleOpenPicker}
      onKeyDown={handleKeyDown}
    >
      <input
        ref={inputRef}
        type="file"
        id={id}
        onChange={handleFileChange}
        className="hidden"
        disabled={locked}
        accept={accept}
        tabIndex={-1}
      />

      <div className="pointer-events-none flex h-full min-h-48 flex-col items-center justify-center p-10 text-center select-none">
        <div className="relative mb-3">
          {value ? (
            <div className="relative inline-flex">
              <FileIcon aria-hidden="true" className="size-10 text-blue-500 dark:text-blue-400" />
              <div className="absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full border border-gray-200 bg-white shadow-xs dark:border-gray-700 dark:bg-gray-900">
                {loading ? (
                  <Spinner
                    size={12}
                    className="text-blue-500 dark:text-blue-400"
                    aria-label="Extracting text from PDF"
                  />
                ) : (
                  <CheckIcon
                    aria-hidden="true"
                    className="size-3.5 text-green-600 dark:text-green-400"
                  />
                )}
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
              {loading ? "Extracting text from PDF…" : formatFileSize(value.size)}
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
  );
}
