import { useState, useRef, useLayoutEffect } from "react";
import { useNavigate } from "react-router";

import { RenameNotebookModal } from "@/app/pages/notebook/RenameNotebookModal";
import {
  NotebookIcon,
  DotsVerticalIcon,
  EditIcon,
  DeleteIcon,
  FolderIcon,
} from "@/components/icons";
import {
  Alert,
  Button,
  Chip,
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
  Menu,
  MenuLabel,
  Modal,
  IconButton,
  SelectList,
  Spinner,
  TextField,
  Tooltip,
  MenuTrigger,
  MenuContent,
  MenuItem,
} from "@/components/ui";
import { useFetch, useShortcut } from "@/hooks";
import type { Folder, Notebook } from "@/interfaces";
import { cn } from "@/lib/utils";

interface NotebookCardProps {
  notebook: Notebook;
  viewMode?: "grid" | "list";
  folders?: Folder[];
  folderTitle?: string;
  onChange?: () => void;
  isDragging?: boolean;
  onPointerDown?: (e: React.PointerEvent<HTMLDivElement>, notebook: Notebook) => void;
}

export function NotebookCard({
  notebook,
  viewMode = "grid",
  folders,
  folderTitle,
  onChange,
  isDragging = false,
  onPointerDown,
}: NotebookCardProps) {
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState<string>("");
  const [isDeleted, setIsDeleted] = useState<boolean>(false);
  const [isRenameModalOpen, setIsRenameModalOpen] = useState<boolean>(false);
  const [newTitle, setNewTitle] = useState<string>(notebook.title);
  const [isMoveModalOpen, setIsMoveModalOpen] = useState<boolean>(false);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(
    notebook.folderId ?? null,
  );
  const navigate = useNavigate();

  const firstDateRef = useRef<HTMLSpanElement>(null);
  const secondDateRef = useRef<HTMLSpanElement>(null);
  const [sameLine, setSameLine] = useState(true);

  useLayoutEffect(() => {
    const check = () => {
      const first = firstDateRef.current;
      const second = secondDateRef.current;
      if (first && second) {
        setSameLine(
          Math.abs(first.getBoundingClientRect().top - second.getBoundingClientRect().top) < 1,
        );
      }
    };
    check();
    const observer = new ResizeObserver(check);
    const parent = firstDateRef.current?.parentElement;
    if (parent) observer.observe(parent);
    window.addEventListener("resize", check);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", check);
    };
  }, []);

  const {
    loading: deletingNotebook,
    error: deleteError,
    refetch: deleteNotebook,
  } = useFetch<Notebook>(
    "/notebooks",
    {
      method: "DELETE",
      data: {
        id: notebook.id,
      },
      onSuccess: () => {
        useFetch.clearCache(`/notebooks/${notebook.id}`);
        useFetch.clearCache(`/notebooks`);
        useFetch.clearCache(`/notes`);
      },
    },
    false,
  );

  const {
    loading: renamingNotebook,
    error: renameError,
    refetch: renameNotebook,
  } = useFetch<Notebook>(
    "/notebooks",
    {
      method: "PUT",
      data: {
        id: notebook.id,
        title: newTitle,
      },
      onSuccess: () => {
        useFetch.clearCache(`/notebooks/${notebook.id}`);
        useFetch.clearCache(`/notebooks`);
        useFetch.clearCache(`/notes`);
      },
    },
    false,
  );

  async function handleRenameNotebook() {
    try {
      await renameNotebook();
      setIsRenameModalOpen(false);
      useFetch.clearCache(`/notebooks`);
      useFetch.clearCache(`/notebooks/${notebook.id}`);
      onChange?.();
    } catch (error) {
      console.error("Error renaming notebook:", error);
      useFetch.clearCache(`/notebooks`);
      useFetch.clearCache(`/notebooks/${notebook.id}`);
      onChange?.();
    }
  }

  const { loading: movingNotebook, refetch: moveNotebook } = useFetch<Notebook>(
    "/notebooks",
    {
      method: "PUT",
      data: {
        id: notebook.id,
        folderId: selectedFolderId,
        removeFolder: selectedFolderId === null,
      },
      onSuccess: () => {
        useFetch.clearCache("/notebooks");
        setIsMoveModalOpen(false);
        onChange?.();
      },
    },
    false,
  );

  function handleOpenMoveModal() {
    setSelectedFolderId(notebook.folderId ?? null);
    setIsMoveModalOpen(true);
  }

  async function handleMoveNotebook() {
    if ((notebook.folderId ?? null) === selectedFolderId) {
      setIsMoveModalOpen(false);
      return;
    }
    await moveNotebook();
  }

  async function handleDeleteNotebook() {
    try {
      await deleteNotebook();
      setIsDeleted(true);
      setIsDeleteModalOpen(false);
      setDeleteConfirmation("");
      useFetch.clearCache("/notebooks");
      onChange?.();
    } catch (error) {
      console.error("Error deleting notebook:", error);
    }
  }

  const formatDate = (date: Date) => {
    return new Date(date)
      .toLocaleDateString("es-ES", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
      .replace(".", "");
  };

  const handleMenuClick = (e: React.MouseEvent) => {
    e.stopPropagation();
  };

  const handleMenuKeyDown = useShortcut("dialog-activate", () => {}, {
    preventDefault: false,
    stopPropagation: true,
  });

  const handleCardClick = () => {
    navigate(`/notebook/${notebook.id}`);
    window.scrollTo(0, 0);
  };

  const handleCardKeyDown = useShortcut("dialog-activate", handleCardClick);

  if (isDeleted) {
    return null;
  }

  const baseClasses = cn(
    "group z-10 cursor-pointer rounded-xs border transition-colors duration-150 select-none",
    "bg-white dark:bg-gray-900",
    "border-gray-200 dark:border-gray-800",
    "hover:border-blue-300 hover:bg-blue-50/60 dark:hover:border-gray-600 dark:hover:bg-gray-800",
    "focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/25 focus-visible:outline-none dark:focus-visible:border-blue-400 dark:focus-visible:ring-blue-400/25",
  );

  const gridClasses = cn("flex h-42 w-full flex-col justify-between p-4");
  const listClasses = cn("flex h-20 w-full flex-row items-center justify-between p-4");

  const renderMenuItems = () => (
    <>
      {folders && (
        <MenuItem
          icon={<FolderIcon className="size-4" />}
          label="Move to folder"
          onClick={handleOpenMoveModal}
        />
      )}
      <MenuItem
        icon={<EditIcon className="size-4" />}
        label="Rename"
        onClick={() => setIsRenameModalOpen(true)}
      />
      <MenuItem
        icon={<DeleteIcon className="size-4" />}
        label="Delete"
        onClick={() => setIsDeleteModalOpen(true)}
        variant="danger"
      />
    </>
  );

  const renderContextMenuItems = () => (
    <>
      {folders && (
        <ContextMenuItem
          icon={<FolderIcon className="size-4" />}
          label="Move to folder"
          onClick={handleOpenMoveModal}
        />
      )}
      <ContextMenuItem
        icon={<EditIcon className="size-4" />}
        label="Rename"
        onClick={() => setIsRenameModalOpen(true)}
      />
      <ContextMenuItem
        icon={<DeleteIcon className="size-4" />}
        label="Delete"
        onClick={() => setIsDeleteModalOpen(true)}
        variant="danger"
      />
    </>
  );

  const renderMenu = () => (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onClick={handleMenuClick}
      onKeyDown={handleMenuKeyDown}
      className="-mr-1 shrink-0 opacity-100 transition-opacity duration-150 has-aria-expanded:opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100"
    >
      <Menu>
        <Tooltip text="More options" position="top">
          <MenuTrigger>
            <IconButton
              icon={<DotsVerticalIcon />}
              size="sm"
              ariaLabel="More options"
              variant="ghost"
            />
          </MenuTrigger>
        </Tooltip>
        <MenuContent>{renderMenuItems()}</MenuContent>
      </Menu>
    </div>
  );

  const renderFolderBadge = () => {
    if (!folderTitle) return null;
    return (
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="min-w-0"
      >
        <Chip
          size="sm"
          icon={<FolderIcon className="size-3 text-blue-500 dark:text-blue-400" />}
          title={folderTitle}
          className="max-w-32 border-gray-200/80 bg-gray-50/80 text-gray-600 dark:border-gray-700/80 dark:bg-gray-800/80 dark:text-gray-300"
        >
          {folderTitle}
        </Chip>
      </div>
    );
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger>
        <div
          role="button"
          tabIndex={0}
          onPointerDown={(e) => onPointerDown?.(e, notebook)}
          className={cn(baseClasses, {
            [gridClasses]: viewMode === "grid",
            [listClasses]: viewMode === "list",
            "opacity-40": isDragging,
          })}
          onClick={handleCardClick}
          onKeyDown={handleCardKeyDown}
        >
          {viewMode === "grid" ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-xs bg-blue-50 text-blue-600 transition-colors duration-150 group-hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400 dark:group-hover:bg-blue-900/50">
                  <NotebookIcon className="size-4" />
                </div>
                <div className="flex min-w-0 items-center gap-1.5">
                  {renderFolderBadge()}
                  {renderMenu()}
                </div>
              </div>

              <div>
                <h2 className="mb-1 line-clamp-2 text-lg font-semibold text-gray-900 transition-colors duration-150 group-hover:text-blue-900 dark:text-gray-100 dark:group-hover:text-blue-100">
                  {notebook.title}
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  <span ref={firstDateRef} className="whitespace-nowrap">
                    Created {formatDate(notebook.createdAt)}
                  </span>
                  {sameLine ? " - " : " "}
                  <span ref={secondDateRef} className="whitespace-nowrap">
                    Modified {formatDate(notebook.lastActivityAt ?? notebook.updatedAt)}
                  </span>
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-xs bg-blue-50 text-blue-600 transition-colors duration-150 group-hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400 dark:group-hover:bg-blue-900/50">
                  <NotebookIcon className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-lg font-semibold text-gray-900 transition-colors duration-150 group-hover:text-blue-900 dark:text-gray-100 dark:group-hover:text-blue-100">
                    {notebook.title}
                  </h2>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Created {formatDate(notebook.createdAt)} - Modified{" "}
                    {formatDate(notebook.lastActivityAt ?? notebook.updatedAt)}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {renderFolderBadge()}
                {renderMenu()}
              </div>
            </>
          )}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>{renderContextMenuItems()}</ContextMenuContent>

      <RenameNotebookModal
        isOpen={isRenameModalOpen}
        onClose={() => {
          setIsRenameModalOpen(false);
          setNewTitle(notebook.title);
        }}
        newTitle={newTitle}
        setNewTitle={setNewTitle}
        handleRenameNotebook={handleRenameNotebook}
        renamingNotebook={renamingNotebook}
        renameError={renameError}
      />

      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          setIsDeleteModalOpen(false);
          setDeleteConfirmation("");
        }}
        title={`Delete notebook "${notebook.title}"`}
        onSubmit={() => {
          if (deleteConfirmation.toLowerCase() === "delete this notebook" && !deletingNotebook) {
            handleDeleteNotebook();
          }
        }}
        actions={
          <>
            <Button variant="secondary" onClick={() => setIsDeleteModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={handleDeleteNotebook}
              disabled={
                deleteConfirmation.toLowerCase() !== "delete this notebook" || deletingNotebook
              }
              icon={deletingNotebook ? <Spinner /> : undefined}
            >
              {deletingNotebook ? "Deleting" : "Delete"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-400">
            <span className="font-semibold">This is permanent.</span> Deleting this notebook will
            erase all notes and data inside it, and it can't be undone.
          </p>

          <TextField
            id="delete-confirmation"
            label="Type 'delete this notebook' below to confirm"
            type="text"
            value={deleteConfirmation}
            onChange={(e) => setDeleteConfirmation(e.target.value)}
            autoFocus
          />

          {deleteError && <Alert variant="danger" message={deleteError.message} />}
        </div>
      </Modal>

      <Modal
        isOpen={isMoveModalOpen}
        onClose={() => setIsMoveModalOpen(false)}
        title={`Move "${notebook.title}"`}
        actions={
          <>
            <Button variant="secondary" onClick={() => setIsMoveModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={handleMoveNotebook}
              disabled={movingNotebook}
              icon={movingNotebook ? <Spinner className="size-4" /> : undefined}
            >
              {movingNotebook ? "Moving" : "Move"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-2">
          <MenuLabel>Move to folder</MenuLabel>
          <SelectList
            options={(folders ?? []).map((folder) => ({
              id: folder.id,
              label: folder.title,
              icon: <FolderIcon className="size-4" />,
            }))}
            selectedId={selectedFolderId}
            onSelect={setSelectedFolderId}
            emptyText="You don't have any folders yet, create one to organize your notebooks."
          />
          {selectedFolderId === null && (notebook.folderId ?? null) !== null && (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              This will remove the notebook from its current folder.
            </p>
          )}
        </div>
      </Modal>
    </ContextMenu>
  );
}
