import { useState } from "react";

import {
  ChevronIcon,
  DeleteIcon,
  DotsVerticalIcon,
  EditIcon,
  FolderIcon,
} from "@/components/icons";
import {
  Alert,
  Button,
  IconButton,
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  Modal,
  Spinner,
  TextField,
  Tooltip,
} from "@/components/ui";
import { useStoredValue, useFetch } from "@/hooks";
import type { SourceGroup } from "@/interfaces";
import { cn } from "@/lib/utils";

interface SourceGroupSectionProps {
  notebookId: string;
  group: SourceGroup;
  children: React.ReactNode;
  onChanged?: () => void;
  isDropTarget?: boolean;
  onDragOver?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragLeave?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDrop?: (e: React.DragEvent<HTMLDivElement>) => void;
}

export function SourceGroupSection({
  notebookId,
  group,
  children,
  onChanged,
  isDropTarget = false,
  onDragOver,
  onDragLeave,
  onDrop,
}: SourceGroupSectionProps) {
  const { value: collapsed, setValue: setCollapsed } = useStoredValue<boolean>(
    `sourceGroupCollapsed-${notebookId}-${group.id}`,
    false,
  );
  const [isRenameModalOpen, setIsRenameModalOpen] = useState<boolean>(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);
  const [newTitle, setNewTitle] = useState<string>(group.title);

  const groupEndpoint = `notebooks/${notebookId}/source-groups/${group.id}`;

  const {
    loading: renamingGroup,
    error: renameError,
    clearError: clearRenameError,
    refetch: renameGroup,
  } = useFetch<SourceGroup>(
    groupEndpoint,
    {
      method: "PATCH",
      data: { title: newTitle.trim() },
      onSuccess: () => {
        useFetch.clearCache(`notebooks/${notebookId}/source-groups`);
        setIsRenameModalOpen(false);
        onChanged?.();
      },
      onError: (error) => {
        console.error("Error renaming source group:", error.message);
      },
    },
    false,
  );

  const {
    loading: deletingGroup,
    error: deleteError,
    clearError: clearDeleteError,
    refetch: deleteGroup,
  } = useFetch<void>(
    groupEndpoint,
    {
      method: "DELETE",
      onSuccess: () => {
        useFetch.clearCache(`notebooks/${notebookId}/source-groups`);
        useFetch.clearCache(`/notebooks/${notebookId}`);
        setIsDeleteModalOpen(false);
        onChanged?.();
      },
      onError: (error) => {
        console.error("Error deleting source group:", error.message);
      },
    },
    false,
  );

  async function handleRenameGroup() {
    if (!newTitle.trim() || newTitle.trim() === group.title) {
      setIsRenameModalOpen(false);
      setNewTitle(group.title);
      return;
    }
    await renameGroup();
  }

  return (
    <div
      className={cn("flex flex-col rounded-xs transition-colors duration-150", {
        "bg-blue-50/60 ring-1 ring-blue-300 dark:bg-blue-900/10 dark:ring-blue-700": isDropTarget,
      })}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="group flex items-center gap-1 rounded-xs">
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-xs px-1.5 py-1.5 text-left transition-colors duration-150 hover:bg-gray-100/70 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none focus-visible:ring-inset dark:hover:bg-gray-800/60 dark:focus-visible:ring-blue-400"
          aria-expanded={!collapsed}
        >
          <span className="shrink-0 text-gray-400 dark:text-gray-500">
            <ChevronIcon className="size-4" direction={collapsed ? "right" : "down"} />
          </span>
          <span className="shrink-0 text-blue-500 dark:text-blue-400">
            <FolderIcon className="size-4" />
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-700 dark:text-gray-200">
            {group.title}
          </span>
        </button>
        <div
          onClick={(e) => e.stopPropagation()}
          className="shrink-0 opacity-100 transition-opacity duration-150 has-aria-expanded:opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100"
        >
          <Menu>
            <Tooltip text="Group options" position="top">
              <MenuTrigger>
                <IconButton
                  icon={<DotsVerticalIcon className="size-3.5" />}
                  size="sm"
                  ariaLabel="Group options"
                  variant="ghost"
                />
              </MenuTrigger>
            </Tooltip>
            <MenuContent align="right">
              <MenuItem
                icon={<EditIcon className="size-4" />}
                label="Rename group"
                onClick={() => {
                  setNewTitle(group.title);
                  clearRenameError();
                  setIsRenameModalOpen(true);
                }}
              />
              <MenuItem
                icon={<DeleteIcon className="size-4" />}
                label="Delete group"
                variant="danger"
                onClick={() => {
                  clearDeleteError();
                  setIsDeleteModalOpen(true);
                }}
              />
            </MenuContent>
          </Menu>
        </div>
      </div>

      {!collapsed && <div className="flex flex-col gap-2 pt-1">{children}</div>}

      <Modal
        isOpen={isRenameModalOpen}
        onClose={() => {
          if (renamingGroup) return;
          setIsRenameModalOpen(false);
          setNewTitle(group.title);
          clearRenameError();
        }}
        closeOnOutsideClick={!renamingGroup}
        closeOnEscape={!renamingGroup}
        title="Rename group"
        onSubmit={() => {
          if (newTitle.trim() && !renamingGroup) void handleRenameGroup();
        }}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setIsRenameModalOpen(false);
                setNewTitle(group.title);
                clearRenameError();
              }}
              disabled={renamingGroup}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={handleRenameGroup}
              disabled={!newTitle.trim() || renamingGroup || newTitle.trim() === group.title}
              icon={renamingGroup ? <Spinner className="size-4" /> : undefined}
            >
              {renamingGroup ? "Saving..." : "Save"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <TextField
            id={`source-group-rename-${group.id}`}
            label="Name your group"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="e.g., Background, Methods, Results…"
            autoFocus
          />
          {renameError && (
            <Alert
              variant="danger"
              message={renameError.message || "We couldn't rename this group."}
            />
          )}
        </div>
      </Modal>

      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          if (deletingGroup) return;
          setIsDeleteModalOpen(false);
          clearDeleteError();
        }}
        closeOnOutsideClick={!deletingGroup}
        closeOnEscape={!deletingGroup}
        title="Delete group"
        actions={
          <>
            <Button
              variant="secondary"
              disabled={deletingGroup}
              onClick={() => {
                setIsDeleteModalOpen(false);
                clearDeleteError();
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => void deleteGroup()}
              disabled={deletingGroup}
              icon={deletingGroup ? <Spinner className="size-4" /> : undefined}
            >
              {deletingGroup ? "Deleting..." : "Delete"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-gray-600 dark:text-gray-300">
            You&apos;re about to delete <span className="font-semibold">{group.title}</span>. This
            can&apos;t be undone, any sources inside will stay in your notebook, just ungrouped.
          </p>
          {deleteError && (
            <Alert
              variant="danger"
              message={deleteError.message || "We couldn't delete this group."}
            />
          )}
        </div>
      </Modal>
    </div>
  );
}
