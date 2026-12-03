import { lazy, useCallback, useEffect, useRef, useState } from "react";

import { DeleteIcon, DotsVerticalIcon, RestartIcon } from "@/components/icons";
import {
  Alert,
  Button,
  IconButton,
  Modal,
  Spinner,
  Tooltip,
  Menu,
  MenuTrigger,
  MenuContent,
  MenuItem,
  ViewerFrame,
} from "@/components/ui";
import { useFetch, useShortcut } from "@/hooks";
import type { Note } from "@/interfaces";
import { cn } from "@/lib/utils";
const Editor = lazy(() => import("./Editor").then((module) => ({ default: module.Editor })));

interface NoteEditorProps {
  note: Note;
  handleCloseNote: () => void;
  onNoteDeleted: () => void;
  onNoteUpdated?: (note: Note) => void;
  className?: string;
}

export function NoteEditor({ note, className, onNoteDeleted, onNoteUpdated }: NoteEditorProps) {
  const {
    data: fullNote,
    loading,
    error,
    refetch: refetchNote,
  } = useFetch<Note>(`/notes/${note.id}`);

  const [newTitle, setNewTitle] = useState<string>(note.title);
  const [content, setContent] = useState<string>("");
  const [originalContent, setOriginalContent] = useState<string>("");
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);

  const hydratedNoteIdRef = useRef<string | null>(null);
  const savingSnapshotRef = useRef<string>("");

  useEffect(() => {
    setNewTitle(note.title);
  }, [note.title]);

  useEffect(() => {
    hydratedNoteIdRef.current = null;
    setContent("");
    setOriginalContent("");
    setIsSaving(false);
    setSaveError(null);
  }, [note.id]);

  useEffect(() => {
    if (fullNote && fullNote.id === note.id && hydratedNoteIdRef.current !== note.id) {
      hydratedNoteIdRef.current = note.id;
      const noteContent = fullNote.content || "";
      setContent(noteContent);
      setOriginalContent(noteContent);
      if (fullNote.title) {
        setNewTitle(fullNote.title);
      }
    }
  }, [fullNote, note.id]);

  const { loading: updatingNote, refetch: updateNote } = useFetch<Note>(
    `/notes`,
    {
      method: "PUT",
      data: {
        id: note.id,
        title: newTitle.trim(),
      },
      onSuccess: (updatedNote) => {
        useFetch.clearCache(`/notes/${note.id}`);
        useFetch.clearCache(`/notes?notebookId=${note.notebookId}`);
        const savedTitle = updatedNote?.title?.trim() || newTitle.trim();
        setNewTitle(savedTitle);
        setSaveError(null);
        if (updatedNote && onNoteUpdated) {
          onNoteUpdated(updatedNote);
        }
      },
      onError: (err) => {
        console.error("Error updating note:", err.message);
        setNewTitle(note.title);
        setSaveError("Couldn't save title");
      },
    },
    false,
  );

  const { refetch: saveNoteContent } = useFetch<Note>(
    `/notes`,
    {
      method: "PUT",
      data: {
        id: note.id,
        content,
      },
      onSuccess: () => {
        useFetch.clearCache(`/notes/${note.id}`);
        setIsSaving(false);
        setSaveError(null);
        setOriginalContent(savingSnapshotRef.current);
      },
      onError: (err) => {
        console.error("Error saving note content:", err.message);
        setIsSaving(false);
        setSaveError(err.message || "Couldn't save changes");
      },
    },
    false,
  );

  const triggerSaveContent = useCallback(() => {
    savingSnapshotRef.current = content;
    setIsSaving(true);
    setSaveError(null);
    void saveNoteContent(true, false);
  }, [content, saveNoteContent]);

  useEffect(() => {
    if (content === originalContent || !fullNote || isSaving || saveError) return;

    const timeoutId = setTimeout(() => {
      triggerSaveContent();
    }, 1000);

    return () => clearTimeout(timeoutId);
  }, [content, originalContent, fullNote, isSaving, saveError, triggerSaveContent]);

  const handleContentChange = useCallback((nextContent: string) => {
    setSaveError(null);
    setContent(nextContent);
  }, []);

  const {
    loading: deletingNote,
    error: deleteError,
    clearError: clearDeleteError,
    refetch: deleteNote,
  } = useFetch<Note>(
    `/notes/${note.id}`,
    {
      method: "DELETE",
      onSuccess: () => {
        useFetch.clearCache(`/notes/${note.id}`);
        useFetch.clearCache(`/notes?notebookId=${note.notebookId}`);
        setIsDeleteModalOpen(false);
        onNoteDeleted();
      },
      onError: (err) => {
        console.error("Error deleting note:", err.message);
      },
    },
    false,
  );

  const handleTitleKeyDown = useShortcut("dialog-confirm", (event) => {
    (event.currentTarget as HTMLInputElement).blur();
  });

  const handleTitleBlur = () => {
    const trimmed = newTitle.trim();
    if (!trimmed) {
      setNewTitle(note.title);
      return;
    }
    if (trimmed !== note.title) {
      void updateNote(true);
    }
  };

  return (
    <>
      <ViewerFrame className={className}>
        <div className="flex h-15 shrink-0 items-center px-4 pt-4 pb-3">
          <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
            <span className="hidden shrink-0 text-xs font-medium tracking-wide text-gray-500 uppercase md:block dark:text-gray-400">
              Note /{" "}
            </span>
            <input
              className={cn(
                "w-full truncate border-none bg-transparent p-0 text-lg font-semibold transition-colors duration-200 focus:ring-0 focus:outline-none",
                {
                  "text-blue-600 dark:text-blue-400": updatingNote,
                },
              )}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onBlur={handleTitleBlur}
              onKeyDown={handleTitleKeyDown}
              disabled={updatingNote}
              placeholder="Give your note a title..."
            />
          </div>
          <div className="flex items-center gap-1">
            {saveError ? (
              <Tooltip text={`${saveError} — click to retry`} position="bottom">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={triggerSaveContent}
                  icon={<RestartIcon className="size-3.5" />}
                  className="text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                >
                  Retry save
                </Button>
              </Tooltip>
            ) : (
              (isSaving || content !== originalContent) && (
                <Tooltip
                  text="Saving..."
                  position="top"
                  className="flex items-center justify-center text-gray-600 dark:text-gray-400"
                >
                  <Spinner />
                </Tooltip>
              )
            )}
            <Menu>
              <MenuTrigger>
                <IconButton
                  icon={<DotsVerticalIcon />}
                  variant="ghost"
                  size="sm"
                  ariaLabel="More options"
                />
              </MenuTrigger>
              <MenuContent>
                <MenuItem
                  icon={<DeleteIcon />}
                  label="Delete note"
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

        {loading && (
          <div className="flex size-full items-center justify-center">
            <Spinner />
          </div>
        )}
        {error && (
          <div className="flex flex-col items-start gap-3 p-4">
            <Alert variant="danger" message={`We couldn't load this note: ${error.message}`} />
            <Button
              variant="ghost"
              size="sm"
              icon={<RestartIcon className="h-4 w-4" />}
              onClick={() => void refetchNote(true)}
            >
              Try again
            </Button>
          </div>
        )}
        {fullNote && !loading && !error && (
          <div className="flex flex-1 flex-col overflow-hidden">
            <Editor
              key={fullNote.id}
              initialContent={fullNote.content || ""}
              onContentChange={handleContentChange}
              placeholder="Write your note content here..."
              autoFocus
            />
          </div>
        )}
      </ViewerFrame>

      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          if (deletingNote) return;
          setIsDeleteModalOpen(false);
          clearDeleteError();
        }}
        closeOnOutsideClick={!deletingNote}
        closeOnEscape={!deletingNote}
        title="Delete note"
        actions={
          <>
            <Button
              variant="secondary"
              disabled={deletingNote}
              onClick={() => {
                setIsDeleteModalOpen(false);
                clearDeleteError();
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={deletingNote}
              onClick={async () => {
                await deleteNote();
              }}
              icon={deletingNote ? <Spinner /> : <DeleteIcon />}
            >
              {deletingNote ? "Deleting" : "Delete"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            This will permanently delete the note, and you won't be able to undo it.
          </p>
          {deleteError && (
            <div className="text-sm text-red-500">
              We couldn't delete this note: {deleteError.message}
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}
