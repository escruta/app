import { useEffect, useRef, useState } from "react";

import { DeleteIcon, DotsVerticalIcon, EditIcon, FolderIcon } from "@/components/icons";
import {
  Alert,
  Button,
  Checkbox,
  IconButton,
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuTrigger,
  Modal,
  SelectList,
  Spinner,
  TextField,
  Tooltip,
} from "@/components/ui";
import { useFetch, useShortcut } from "@/hooks";
import type { Source, SourceGroup } from "@/interfaces";
import { cn } from "@/lib/utils";
import { getSourceIcon } from "@/lib/utils/index";

const DRAG_PREVIEW_MAX_WIDTH = 240;

function isLinuxPlatform(): boolean {
  return /linux/i.test(`${navigator.userAgent} ${navigator.platform}`);
}

interface SourceChipProps {
  source: Source;
  notebookId?: string;
  groups?: SourceGroup[];
  className?: string;
  onSourceSelect?: (source: Source) => void;
  selected?: boolean;
  onToggle?: (selected: boolean) => void;
  onRename?: (source: Source) => void;
  onDelete?: () => void;
  onMove?: () => void;
  onDragStart?: (source: Source) => void;
  onDragEnd?: () => void;
  isDragging?: boolean;
}

export function SourceChip({
  source,
  notebookId,
  groups,
  className,
  onSourceSelect,
  selected = false,
  onToggle,
  onRename,
  onDelete,
  onMove,
  onDragStart,
  onDragEnd,
  isDragging = false,
}: SourceChipProps) {
  const isPending = source.status === "PENDING";
  const isFailed = source.status === "FAILED";

  const [isMoveModalOpen, setIsMoveModalOpen] = useState<boolean>(false);
  const [isRenameModalOpen, setIsRenameModalOpen] = useState<boolean>(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);
  const [newTitle, setNewTitle] = useState<string>(source.title);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(source.groupId ?? null);
  const dragPreviewRef = useRef<HTMLElement | null>(null);
  const dragPreviewSizeRef = useRef<{ width: number; height: number } | null>(null);

  useEffect(() => {
    return () => {
      dragPreviewRef.current?.remove();
      dragPreviewRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isDragging || !isLinuxPlatform()) return;

    const handleDragOver = (e: DragEvent) => {
      if (e.clientX === 0 && e.clientY === 0) return;
      moveDragPreview(e.clientX, e.clientY);
    };

    document.addEventListener("dragover", handleDragOver, true);

    return () => {
      document.removeEventListener("dragover", handleDragOver, true);
    };
  }, [isDragging]);

  function removeDragPreview() {
    dragPreviewRef.current?.remove();
    dragPreviewRef.current = null;
    dragPreviewSizeRef.current = null;
  }

  function moveDragPreview(clientX: number, clientY: number) {
    const preview = dragPreviewRef.current;
    const size = dragPreviewSizeRef.current;
    if (!preview || !size) return;

    preview.style.transform = `translate(${clientX - size.width / 2}px, ${clientY - size.height / 2}px)`;
  }

  function suppressSystemDragImage(e: React.DragEvent<HTMLDivElement>) {
    const blank = document.createElement("canvas");
    blank.width = 1;
    blank.height = 1;
    blank.style.cssText = "position:fixed;top:-9999px;left:-9999px;pointer-events:none;";
    document.body.appendChild(blank);
    window.setTimeout(() => blank.remove(), 0);

    try {
      e.dataTransfer.setDragImage(blank, 0, 0);
    } catch {
      blank.remove();
    }
  }

  function createDragPreview(element: HTMLElement) {
    removeDragPreview();

    const rect = element.getBoundingClientRect();
    const width = Math.min(rect.width, DRAG_PREVIEW_MAX_WIDTH);
    const preview = element.cloneNode(true) as HTMLElement;

    preview.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
    preview.style.position = "fixed";
    preview.style.top = "0";
    preview.style.left = "0";
    preview.style.width = `${width}px`;
    preview.style.height = `${rect.height}px`;
    preview.style.maxWidth = "none";
    preview.style.opacity = "1";
    preview.style.pointerEvents = "none";
    preview.style.transition = "none";
    preview.style.zIndex = "9999";
    preview.setAttribute("aria-hidden", "true");

    document.body.appendChild(preview);
    dragPreviewRef.current = preview;
    dragPreviewSizeRef.current = { width, height: rect.height };
  }

  const {
    loading: deletingSource,
    error: deleteError,
    clearError: clearDeleteError,
    refetch: deleteSource,
  } = useFetch<Source>(
    `notebooks/${notebookId}/sources/${source.id}`,
    {
      method: "DELETE",
      onSuccess: () => {
        useFetch.clearCache(`/notebooks/${notebookId}`);
        useFetch.clearCache(`notebooks/${notebookId}/sources/${source.id}`);
        setIsDeleteModalOpen(false);
        onDelete?.();
      },
    },
    false,
  );

  const {
    loading: renamingSource,
    error: renameError,
    clearError: clearRenameError,
    refetch: renameSource,
  } = useFetch<Source>(
    `notebooks/${notebookId}/sources`,
    {
      method: "PUT",
      data: {
        id: source.id,
        title: newTitle.trim(),
      },
      onSuccess: (updatedSource) => {
        useFetch.clearCache(`/notebooks/${notebookId}`);
        useFetch.clearCache(`notebooks/${notebookId}/sources/${source.id}`);
        setIsRenameModalOpen(false);
        onRename?.(updatedSource);
      },
      onError: (error) => {
        console.error("Error renaming source:", error.message);
      },
    },
    false,
  );

  const {
    loading: movingSource,
    error: moveError,
    clearError: clearMoveError,
    refetch: moveSource,
  } = useFetch<Source>(
    `notebooks/${notebookId}/sources`,
    {
      method: "PUT",
      data: {
        id: source.id,
        groupId: selectedGroupId,
        removeGroup: selectedGroupId === null,
      },
      onSuccess: () => {
        useFetch.clearCache(`/notebooks/${notebookId}`);
        useFetch.clearCache(`notebooks/${notebookId}/source-groups`);
        setIsMoveModalOpen(false);
        onMove?.();
      },
      onError: (error) => {
        console.error("Error moving source:", error.message);
      },
    },
    false,
  );

  function handleOpenMoveModal() {
    setSelectedGroupId(source.groupId ?? null);
    clearMoveError();
    setIsMoveModalOpen(true);
  }

  function handleOpenRenameModal() {
    setNewTitle(source.title);
    clearRenameError();
    setIsRenameModalOpen(true);
  }

  async function handleRenameSource() {
    if (!newTitle.trim() || newTitle.trim() === source.title) {
      setIsRenameModalOpen(false);
      setNewTitle(source.title);
      return;
    }
    await renameSource();
  }

  async function handleMoveSource() {
    if ((source.groupId ?? null) === selectedGroupId) {
      setIsMoveModalOpen(false);
      return;
    }
    await moveSource();
  }

  const handleChipClick = (e: { target: EventTarget | null }) => {
    if (isPending || isFailed) return;
    if ((e.target as HTMLElement).closest("#checkbox")) {
      return;
    }
    onSourceSelect?.(source);
  };

  const handleChipKeyDown = useShortcut("dialog-activate", handleChipClick, {
    enabled: !isPending && !isFailed,
  });

  return (
    <>
      <div
        className={cn(
          "group relative cursor-pointer overflow-hidden rounded-xs border",
          "transition-colors duration-150 select-none",
          "focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none focus-visible:ring-inset dark:focus-visible:ring-blue-400",
          "bg-white dark:bg-gray-900",
          "border-gray-200 dark:border-gray-800",
          {
            "border-blue-300 bg-blue-50/60 hover:bg-blue-100/50 dark:border-blue-700 dark:bg-blue-950/40 dark:hover:bg-blue-950/60":
              selected,
            "hover:border-blue-300 hover:bg-blue-50/60 dark:hover:border-gray-600 dark:hover:bg-gray-800":
              !selected && !isPending && !isFailed,
            "cursor-not-allowed opacity-70": isPending,
            "cursor-not-allowed border-red-300 bg-red-50/40 dark:border-red-800/70 dark:bg-red-950/20":
              isFailed,
            "opacity-40": isDragging,
          },
          className,
        )}
        draggable={!isPending && !isFailed}
        onDragStart={(e) => {
          if (isPending || isFailed) return;
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", source.id);

          if (isLinuxPlatform()) {
            suppressSystemDragImage(e);
            try {
              createDragPreview(e.currentTarget);
              moveDragPreview(e.clientX, e.clientY);
            } catch {
              removeDragPreview();
            }
          }

          onDragStart?.(source);
        }}
        onDragEnd={() => {
          removeDragPreview();
          onDragEnd?.();
        }}
        onClick={handleChipClick}
        onKeyDown={handleChipKeyDown}
        tabIndex={isPending || isFailed ? -1 : 0}
        role="button"
      >
        <div className="relative flex h-full items-center gap-3 p-3">
          <div className="shrink-0 rounded-xs bg-blue-100 p-2 dark:bg-blue-900/50">
            <div className="grid size-4 place-items-center text-blue-600 dark:text-blue-400">
              {isPending ? <Spinner size={16} /> : getSourceIcon(source.type)}
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="line-clamp-1 text-sm font-medium text-gray-900 transition-colors duration-300 group-hover:text-blue-900 dark:text-gray-100 dark:group-hover:text-blue-100">
              {source.title}
            </h2>
            {isFailed && (
              <p className="mt-0.5 text-xs text-red-600 dark:text-red-400">
                We couldn't process this source
              </p>
            )}
          </div>
          {isFailed && notebookId && (
            <div className="z-10 shrink-0" onClick={(e) => e.stopPropagation()}>
              <Tooltip text="Remove this failed source" position="top">
                <IconButton
                  icon={deletingSource ? <Spinner size={16} /> : <DeleteIcon />}
                  variant="ghost"
                  size="sm"
                  ariaLabel="Remove this failed source"
                  className="text-red-600 hover:bg-red-100 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                  onClick={() => deleteSource()}
                  disabled={deletingSource}
                />
              </Tooltip>
            </div>
          )}
          {!isPending && !isFailed && (
            <>
              {notebookId && (
                <div
                  className="shrink-0 opacity-100 transition-opacity duration-150 has-aria-expanded:opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Menu>
                    <Tooltip text="More options" position="top">
                      <MenuTrigger>
                        <IconButton
                          icon={<DotsVerticalIcon className="size-3.5" />}
                          variant="ghost"
                          size="sm"
                          ariaLabel="More options"
                        />
                      </MenuTrigger>
                    </Tooltip>
                    <MenuContent align="right">
                      {groups && (
                        <MenuItem
                          icon={<FolderIcon className="size-4" />}
                          label="Move to group"
                          onClick={handleOpenMoveModal}
                        />
                      )}
                      <MenuItem
                        icon={<EditIcon className="size-4" />}
                        label="Rename source"
                        onClick={handleOpenRenameModal}
                      />
                      <MenuItem
                        icon={<DeleteIcon className="size-4" />}
                        label="Delete source"
                        variant="danger"
                        onClick={() => {
                          clearDeleteError();
                          setIsDeleteModalOpen(true);
                        }}
                      />
                    </MenuContent>
                  </Menu>
                </div>
              )}
              <div
                className="shrink-0"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onToggle?.(!selected);
                }}
              >
                <Checkbox checked={selected} />
              </div>
            </>
          )}
        </div>
      </div>
      {isMoveModalOpen && (
        <Modal
          isOpen={isMoveModalOpen}
          onClose={() => {
            if (movingSource) return;
            setIsMoveModalOpen(false);
            clearMoveError();
          }}
          closeOnOutsideClick={!movingSource}
          closeOnEscape={!movingSource}
          title={`Move "${source.title}"`}
          actions={
            <>
              <Button
                variant="secondary"
                disabled={movingSource}
                onClick={() => {
                  setIsMoveModalOpen(false);
                  clearMoveError();
                }}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleMoveSource}
                disabled={movingSource}
                icon={movingSource ? <Spinner className="size-4" /> : undefined}
              >
                {movingSource ? "Moving" : "Move"}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-2">
            <MenuLabel>Move to group</MenuLabel>
            <SelectList
              options={(groups ?? []).map((group) => ({
                id: group.id,
                label: group.title,
                icon: <FolderIcon className="size-4" />,
              }))}
              selectedId={selectedGroupId}
              onSelect={setSelectedGroupId}
              emptyText="You don't have any groups yet, create one to organize your sources."
            />
            {selectedGroupId === null && (source.groupId ?? null) !== null && (
              <p className="text-sm text-gray-500 dark:text-gray-400">
                This will remove the source from its current group.
              </p>
            )}
            {moveError && (
              <Alert
                variant="danger"
                message={moveError.message || "We couldn't move this source."}
              />
            )}
          </div>
        </Modal>
      )}

      <Modal
        isOpen={isRenameModalOpen}
        onClose={() => {
          if (renamingSource) return;
          setIsRenameModalOpen(false);
          setNewTitle(source.title);
          clearRenameError();
        }}
        closeOnOutsideClick={!renamingSource}
        closeOnEscape={!renamingSource}
        title="Rename source"
        onSubmit={() => {
          if (newTitle.trim() && !renamingSource) void handleRenameSource();
        }}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setIsRenameModalOpen(false);
                setNewTitle(source.title);
                clearRenameError();
              }}
              disabled={renamingSource}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={handleRenameSource}
              disabled={!newTitle.trim() || renamingSource || newTitle.trim() === source.title}
              icon={renamingSource ? <Spinner className="size-4" /> : undefined}
            >
              {renamingSource ? "Saving..." : "Save"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <TextField
            id={`source-rename-${source.id}`}
            label="Name your source"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Give your source a title..."
            autoFocus
          />
          {renameError && (
            <Alert
              variant="danger"
              message={renameError.message || "We couldn't rename this source."}
            />
          )}
        </div>
      </Modal>

      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          if (deletingSource) return;
          setIsDeleteModalOpen(false);
          clearDeleteError();
        }}
        closeOnOutsideClick={!deletingSource}
        closeOnEscape={!deletingSource}
        title="Delete source"
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setIsDeleteModalOpen(false);
                clearDeleteError();
              }}
              disabled={deletingSource}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => void deleteSource()}
              disabled={deletingSource}
              icon={deletingSource ? <Spinner className="size-4" /> : undefined}
            >
              {deletingSource ? "Deleting..." : "Delete"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-gray-600 dark:text-gray-300">
            You&apos;re about to delete <span className="font-semibold">{source.title}</span>. This
            can&apos;t be undone.
          </p>
          {deleteError && (
            <Alert
              variant="danger"
              message={deleteError.message || "We couldn't delete this source."}
            />
          )}
        </div>
      </Modal>
    </>
  );
}
