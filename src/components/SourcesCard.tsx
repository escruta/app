import { useState, useEffect, useMemo, useRef } from "react";

import {
  AddIcon,
  FileIcon,
  FolderAddIcon,
  FolderIcon,
  LinkIcon,
  NoteIcon,
  CompressIcon,
  SearchIcon,
  UploadIcon,
} from "@/components/icons";
import { getSortedItems, type SortOption } from "@/components/settings/lib/sort";
import {
  Alert,
  Button,
  FilePicker,
  MenuLabel,
  Modal,
  SelectList,
  TextField,
  Spinner,
  Menu,
  MenuTrigger,
  MenuContent,
  MenuItem,
  IconButton,
  Tooltip,
  SidePanel,
  PanelList,
  PanelListItem,
  SortMenu,
} from "@/components/ui";
import { useStoredValue, useFetch } from "@/hooks";
import type { Source, SourceGroup } from "@/interfaces";
import type { SourceType } from "@/interfaces";
import { extractPdfMarkdown, fileTitleWithoutExtension } from "@/lib/pdf";
import { cn, getSourceCreationErrorMessage } from "@/lib/utils";

import { SourceChip } from "./SourceChip";
import { SourceGroupSection } from "./SourceGroupSection";
import { WebSearchSourcesModal } from "./WebSearchSourcesModal";

interface SourcesCardProps {
  notebookId: string;
  sources: Source[];
  isLoading?: boolean;
  onSourceSelect?: (source: Source) => void;
  selectedSourceIds?: string[];
  onToggleSource?: (sourceId: string) => void;
  onSelectAll?: (sourceIds: string[]) => void;
  onClearSelection?: () => void;
  onSourcesChange?: () => void;
  onToggleCollapse?: () => void;
}

export function SourcesCard({
  notebookId,
  sources,
  isLoading,
  onSourceSelect,
  selectedSourceIds = [],
  onToggleSource,
  onSelectAll,
  onClearSelection,
  onSourcesChange,
  onToggleCollapse,
}: SourcesCardProps) {
  const [isAddSourceModalOpen, setIsAddSourceModalOpen] = useState<boolean>(false);
  const [isWebSearchModalOpen, setIsWebSearchModalOpen] = useState<boolean>(false);
  const [isNewGroupModalOpen, setIsNewGroupModalOpen] = useState<boolean>(false);
  const [newGroupTitle, setNewGroupTitle] = useState<string>("");

  const [sourceType, setSourceType] = useState<SourceType>("Website");
  const [newSourceLink, setNewSourceLink] = useState<string>("");
  const [newSourceFile, setNewSourceFile] = useState<File | null>(null);
  const [newSourceFileMarkdown, setNewSourceFileMarkdown] = useState<string | null>(null);
  const [newSourceFileIncomplete, setNewSourceFileIncomplete] = useState<boolean>(false);
  const [newSourceFileError, setNewSourceFileError] = useState<string>("");
  const [convertingFile, setConvertingFile] = useState<boolean>(false);
  const [newSourceTextTitle, setNewSourceTextTitle] = useState<string>("");
  const [newSourceTextContent, setNewSourceTextContent] = useState<string>("");
  const [newSourceLinkError, setNewSourceLinkError] = useState<string>("");
  const [newSourceGroupId, setNewSourceGroupId] = useState<string | null>(null);
  const fileExtractionIdRef = useRef(0);
  const fileExtractionAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => fileExtractionAbortRef.current?.abort();
  }, []);

  const [draggingSourceId, setDraggingSourceId] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<string | null | undefined>(undefined);
  const [moveTarget, setMoveTarget] = useState<{ sourceId: string; groupId: string | null } | null>(
    null,
  );
  const [pendingMoves, setPendingMoves] = useState<Record<string, string | null>>({});
  const { value: sortPreference, setValue: setSortPreference } = useStoredValue<SortOption>(
    "sourcesSortPreference",
    "Newest",
  );
  const sortBy = sortPreference ?? "Newest";

  const {
    data: groups,
    loading: groupsLoading,
    refetch: refetchGroups,
  } = useFetch<SourceGroup[]>(`notebooks/${notebookId}/source-groups`);

  const {
    loading: creatingGroup,
    error: createGroupError,
    clearError: clearCreateGroupError,
    refetch: createGroup,
  } = useFetch<SourceGroup>(
    `notebooks/${notebookId}/source-groups`,
    {
      method: "POST",
      data: { title: newGroupTitle.trim() },
      onSuccess: () => {
        setNewGroupTitle("");
        setIsNewGroupModalOpen(false);
        void refetchGroups(true, false);
      },
      onError: (error) => {
        console.error("Error creating source group:", error.message);
      },
    },
    false,
  );

  function handleGroupsChanged() {
    refetchGroups(true);
    onSourcesChange?.();
  }

  async function handleCreateGroup() {
    if (!newGroupTitle.trim()) return;
    await createGroup();
  }

  function resetAddSourceForm() {
    fileExtractionIdRef.current += 1;
    fileExtractionAbortRef.current?.abort();
    fileExtractionAbortRef.current = null;
    setNewSourceLink("");
    setNewSourceFile(null);
    setNewSourceFileMarkdown(null);
    setNewSourceFileIncomplete(false);
    setNewSourceFileError("");
    setConvertingFile(false);
    setNewSourceTextTitle("");
    setNewSourceTextContent("");
    setNewSourceGroupId(null);
    setSourceType("Website");
    setNewSourceLinkError("");
  }

  const handleOpenModal = (type: SourceType) => {
    setSourceType(type);
    setIsAddSourceModalOpen(true);
  };

  async function handleSourceFileChange(file: File | null) {
    const requestId = ++fileExtractionIdRef.current;
    fileExtractionAbortRef.current?.abort();
    fileExtractionAbortRef.current = null;
    setNewSourceFile(file);
    setNewSourceFileMarkdown(null);
    setNewSourceFileIncomplete(false);
    setNewSourceFileError("");
    setNewSourceLinkError("");

    if (!file) {
      setConvertingFile(false);
      return;
    }

    const controller = new AbortController();
    fileExtractionAbortRef.current = controller;
    setConvertingFile(true);
    try {
      const result = await extractPdfMarkdown(file, controller.signal);
      if (fileExtractionIdRef.current !== requestId) return;
      setNewSourceFileMarkdown(result.markdown);
      setNewSourceFileIncomplete(result.incomplete);
    } catch (error) {
      if (fileExtractionIdRef.current !== requestId) return;
      const message = error instanceof Error ? error.message : String(error);
      setNewSourceFileError(message || "This PDF could not be converted.");
    } finally {
      if (fileExtractionAbortRef.current === controller) {
        fileExtractionAbortRef.current = null;
      }
      if (fileExtractionIdRef.current === requestId) {
        setConvertingFile(false);
      }
    }
  }

  const { loading: addingSource, refetch: addSource } = useFetch<Source>(
    sourceType === "File"
      ? `notebooks/${notebookId}/sources/file`
      : sourceType === "Text"
        ? `notebooks/${notebookId}/sources/text`
        : `notebooks/${notebookId}/sources`,
    {
      method: "POST",
      data:
        sourceType === "File"
          ? {
              title: newSourceFile ? fileTitleWithoutExtension(newSourceFile.name) : "",
              content: newSourceFileMarkdown ?? "",
              groupId: newSourceGroupId,
            }
          : sourceType === "Text"
            ? {
                title: newSourceTextTitle,
                content: newSourceTextContent,
                groupId: newSourceGroupId,
              }
            : {
                link: newSourceLink.trim(),
                groupId: newSourceGroupId,
              },
      headers: { "Content-Type": "application/json" },
      onSuccess: () => {
        resetAddSourceForm();
        setIsAddSourceModalOpen(false);
        onSourcesChange?.();
      },
      onError: (error) => {
        console.error("Error adding source:", error.message);
        setNewSourceLinkError(getSourceCreationErrorMessage(error.status, error.message));
      },
    },
    false,
  );

  const { refetch: moveSource } = useFetch<Source>(
    `notebooks/${notebookId}/sources`,
    {
      method: "PUT",
      data: moveTarget
        ? {
            id: moveTarget.sourceId,
            groupId: moveTarget.groupId,
            removeGroup: moveTarget.groupId === null,
          }
        : undefined,
      onSuccess: () => {
        useFetch.clearCache(`/notebooks/${notebookId}`);
        useFetch.clearCache(`notebooks/${notebookId}/source-groups`);
        setMoveTarget(null);
        handleGroupsChanged();
      },
      onError: (error) => {
        console.error("Error moving source:", error.message);
        const sourceId = moveTarget?.sourceId;
        if (sourceId) {
          setPendingMoves((prev) => {
            const next = { ...prev };
            delete next[sourceId];
            return next;
          });
        }
        setMoveTarget(null);
      },
    },
    false,
  );

  useEffect(() => {
    if (moveTarget) moveSource();
  }, [moveTarget, moveSource]);

  useEffect(() => {
    setPendingMoves((prev) => {
      const entries = Object.entries(prev);
      if (entries.length === 0) return prev;
      const next = { ...prev };
      let changed = false;
      for (const [id, groupId] of entries) {
        const source = sources.find((s) => s.id === id);
        if (!source || (source.groupId ?? null) === groupId) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [sources]);

  async function handleAddSource() {
    setNewSourceLinkError("");

    if (sourceType === "File") {
      if (!newSourceFile) {
        setNewSourceLinkError("Please choose a PDF file first");
        return;
      }
      if (convertingFile) return;
      if (!newSourceFileMarkdown?.trim()) {
        setNewSourceLinkError("No readable text could be extracted from this PDF");
        return;
      }
    } else if (sourceType === "Text") {
      if (!newSourceTextTitle.trim() || !newSourceTextContent.trim()) {
        setNewSourceLinkError("Please add both a title and some content");
        return;
      }
    } else {
      if (!newSourceLink.trim()) {
        setNewSourceLinkError("Please enter a valid URL");
        return;
      }

      if (!/^https?:\/\/.+/i.test(newSourceLink.trim())) {
        setNewSourceLinkError("Please enter a valid URL starting with http:// or https://");
        return;
      }

      if (
        /^(https?:\/\/)?([a-z0-9-]+\.)?(youtube\.com\/(watch\?.*v=|embed\/|v\/|shorts\/|live\/)|youtu\.be\/)[a-zA-Z0-9_-]{11}/i.test(
          newSourceLink.trim(),
        )
      ) {
        setNewSourceLinkError("YouTube links are not supported");
        return;
      }
    }

    await addSource();
  }

  function handleModalClose() {
    if (!addingSource) {
      setIsAddSourceModalOpen(false);
      resetAddSourceForm();
    }
  }

  const readySources = useMemo(() => sources.filter((s) => s.status === "READY"), [sources]);
  const existingLinks = useMemo(
    () => sources.flatMap((source) => (source.link ? [source.link] : [])),
    [sources],
  );
  const isAllSelected =
    readySources.length > 0 && readySources.every((s) => selectedSourceIds.includes(s.id));

  const handleSelectAllToggle = () => {
    if (isAllSelected) {
      onClearSelection?.();
    } else if (readySources.length > 0) {
      onSelectAll?.(readySources.map((s) => s.id));
    }
  };

  const renderSourceChip = (source: Source) => (
    <PanelListItem key={source.id}>
      <SourceChip
        source={source}
        notebookId={notebookId}
        groups={groups ?? undefined}
        onSourceSelect={onSourceSelect}
        selected={selectedSourceIds.includes(source.id)}
        onToggle={() => onToggleSource?.(source.id)}
        onRename={() => {
          onSourcesChange?.();
        }}
        onDelete={() => {
          onSourcesChange?.();
        }}
        onMove={() => {
          onSourcesChange?.();
        }}
        onDragStart={(dragged) => setDraggingSourceId(dragged.id)}
        onDragEnd={handleSourceDragEnd}
        isDragging={draggingSourceId === source.id}
      />
    </PanelListItem>
  );

  function handleSourceDragEnd() {
    setDraggingSourceId(null);
    setDragOverTarget(undefined);
  }

  function getGroupId(source: Source): string | null {
    return Object.prototype.hasOwnProperty.call(pendingMoves, source.id)
      ? pendingMoves[source.id]
      : (source.groupId ?? null);
  }

  function handleGroupDragOver(e: React.DragEvent<HTMLDivElement>, target: string | null) {
    if (!draggingSourceId) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    setDragOverTarget(target);
  }

  function handleGroupDragLeave(e: React.DragEvent<HTMLDivElement>) {
    const next = e.relatedTarget as Node | null;
    if (next && e.currentTarget.contains(next)) return;
    setDragOverTarget(undefined);
  }

  function handleGroupDrop(e: React.DragEvent<HTMLDivElement>, target: string | null) {
    e.preventDefault();
    e.stopPropagation();
    const sourceId = draggingSourceId ?? e.dataTransfer.getData("text/plain");
    setDragOverTarget(undefined);
    setDraggingSourceId(null);
    if (!sourceId) return;
    const source = sources.find((s) => s.id === sourceId);
    if (!source || getGroupId(source) === target) return;
    setPendingMoves((prev) => ({ ...prev, [sourceId]: target }));
    setMoveTarget({ sourceId, groupId: target });
  }

  const sortedSources = useMemo(() => getSortedItems(sources ?? [], sortBy), [sources, sortBy]);
  const groupedSources = (groups ?? []).map((group) => ({
    group,
    sources: sortedSources.filter((s) => getGroupId(s) === group.id),
  }));
  const ungroupedSources = sortedSources.filter((s) => !getGroupId(s));
  const hasGroups = (groups ?? []).length > 0;
  const isInitialLoading = Boolean(isLoading) || (groupsLoading && !groups);

  return (
    <>
      <SidePanel
        title="Sources"
        actions={
          <>
            <SortMenu value={sortBy} onChange={setSortPreference} label="sources" />
            <Tooltip text="New group" position="bottom">
              <IconButton
                icon={<FolderAddIcon />}
                onClick={() => setIsNewGroupModalOpen(true)}
                variant="secondary"
                size="sm"
                ariaLabel="New group"
              />
            </Tooltip>
            <Menu>
              <Tooltip text="Add source" position="bottom">
                <MenuTrigger>
                  <IconButton
                    icon={<AddIcon />}
                    variant="primary"
                    size="sm"
                    ariaLabel="Add source"
                  />
                </MenuTrigger>
              </Tooltip>
              <MenuContent>
                <MenuItem
                  icon={<FileIcon />}
                  label="Upload PDF"
                  onClick={() => handleOpenModal("File")}
                />
                <MenuItem
                  icon={<LinkIcon />}
                  label="Website link"
                  onClick={() => handleOpenModal("Website")}
                />
                <MenuItem
                  icon={<SearchIcon />}
                  label="Search the web"
                  onClick={() => setIsWebSearchModalOpen(true)}
                />
                <MenuItem
                  icon={<NoteIcon />}
                  label="Direct text"
                  onClick={() => handleOpenModal("Text")}
                />
              </MenuContent>
            </Menu>
            {onToggleCollapse && (
              <Tooltip text="Collapse panel" position="bottom">
                <IconButton
                  icon={<CompressIcon />}
                  onClick={onToggleCollapse}
                  variant="secondary"
                  size="sm"
                  aria-label="Collapse panel"
                />
              </Tooltip>
            )}
          </>
        }
        contentClassName="px-4"
        loading={isInitialLoading}
      >
        {(() => {
          if ((sources && sources.length > 0) || hasGroups) {
            return (
              <PanelList
                className="flex flex-col gap-2 py-4"
                onDragOver={hasGroups ? (e) => handleGroupDragOver(e, null) : undefined}
                onDragLeave={hasGroups ? handleGroupDragLeave : undefined}
                onDrop={hasGroups ? (e) => handleGroupDrop(e, null) : undefined}
              >
                {readySources.length > 0 && (
                  <PanelListItem>
                    <Button variant="secondary" size="sm" onClick={handleSelectAllToggle}>
                      {isAllSelected ? "Deselect all sources" : "Select all sources"}
                    </Button>
                  </PanelListItem>
                )}
                {hasGroups ? (
                  <>
                    {groupedSources.map(({ group, sources: groupSources }) => (
                      <PanelListItem key={group.id}>
                        <SourceGroupSection
                          notebookId={notebookId}
                          group={group}
                          onChanged={handleGroupsChanged}
                          isDropTarget={dragOverTarget === group.id}
                          onDragOver={(e) => handleGroupDragOver(e, group.id)}
                          onDragLeave={handleGroupDragLeave}
                          onDrop={(e) => handleGroupDrop(e, group.id)}
                        >
                          {groupSources.length > 0 ? (
                            groupSources.map(renderSourceChip)
                          ) : (
                            <p className="px-1 py-1 text-xs text-gray-400 select-none dark:text-gray-500">
                              No sources in this group yet
                            </p>
                          )}
                        </SourceGroupSection>
                      </PanelListItem>
                    ))}
                    {ungroupedSources.length > 0 && (
                      <PanelListItem>
                        <div
                          className={cn(
                            "flex flex-col gap-2 rounded-xs pt-1 transition-colors duration-150",
                            {
                              "bg-blue-50/60 ring-1 ring-blue-300 dark:bg-blue-900/10 dark:ring-blue-700":
                                dragOverTarget === null,
                            },
                          )}
                        >
                          <span className="px-1 text-xs font-medium tracking-wide text-gray-400 uppercase select-none dark:text-gray-500">
                            Ungrouped
                          </span>
                          {ungroupedSources.map(renderSourceChip)}
                        </div>
                      </PanelListItem>
                    )}
                  </>
                ) : (
                  sortedSources.map(renderSourceChip)
                )}
              </PanelList>
            );
          }
          return (
            <div className="flex size-full flex-col items-center justify-start pt-24 text-center">
              <div className="mb-5 flex size-20 items-center justify-center rounded-xs border border-blue-300 bg-blue-50 shadow-sm dark:border-blue-700 dark:bg-blue-950/30">
                <div className="size-10 text-blue-500 dark:text-blue-400">
                  <UploadIcon />
                </div>
              </div>
              <h3 className="mb-2 text-lg font-semibold text-gray-900 dark:text-gray-100">
                No sources yet
              </h3>
              <p className="max-w-xs text-sm leading-relaxed text-gray-500 dark:text-gray-400">
                Start gathering information by uploading a PDF, adding a web link, pasting text, or
                searching the web.
              </p>
            </div>
          );
        })()}
      </SidePanel>

      {isAddSourceModalOpen && (
        <Modal
          isOpen={isAddSourceModalOpen}
          onClose={handleModalClose}
          title={
            sourceType === "File"
              ? "Upload PDF"
              : sourceType === "Website"
                ? "Add website link"
                : "Add direct text"
          }
          width="md"
          closeOnOutsideClick={!addingSource}
          closeOnEscape={!addingSource}
          actions={
            <div className="flex w-full justify-end gap-3">
              <Button variant="secondary" onClick={handleModalClose}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleAddSource}
                disabled={
                  (sourceType === "File" &&
                    (!newSourceFile || convertingFile || !newSourceFileMarkdown?.trim())) ||
                  (sourceType === "Website" && !newSourceLink.trim()) ||
                  (sourceType === "Text" &&
                    (!newSourceTextTitle.trim() || !newSourceTextContent.trim())) ||
                  addingSource ||
                  convertingFile
                }
                icon={addingSource ? <Spinner /> : <AddIcon />}
              >
                {addingSource ? "Adding" : "Add"}
              </Button>
            </div>
          }
        >
          <div className="flex flex-col">
            {sourceType === "File" && (
              <div className="flex w-full flex-col gap-4">
                <FilePicker
                  id="source-file"
                  onChange={(file) => {
                    void handleSourceFileChange(file);
                  }}
                  value={newSourceFile}
                  disabled={addingSource}
                  loading={convertingFile}
                  accept=".pdf,application/pdf"
                  placeholder="PDF up to 50 MB"
                  className="h-full"
                />
                {newSourceFileError && <Alert variant="danger" message={newSourceFileError} />}
                {newSourceFileIncomplete && (
                  <Alert
                    variant="warning"
                    message="Some pages could not be extracted completely. Check the source after adding it."
                  />
                )}
              </div>
            )}

            {sourceType === "Website" && (
              <div className="flex w-full flex-col gap-4">
                <TextField
                  id="source-link"
                  label="Website URL"
                  type="url"
                  value={newSourceLink}
                  onChange={(e) => setNewSourceLink(e.target.value)}
                  placeholder="https://example.com"
                  autoFocus
                  className="mb-0"
                />
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  Paste a link to an article or blog post to extract its content
                </p>
              </div>
            )}

            {sourceType === "Text" && (
              <div className="flex w-full flex-col gap-4">
                <TextField
                  id="source-text-title"
                  label="Title"
                  type="text"
                  value={newSourceTextTitle}
                  onChange={(e) => setNewSourceTextTitle(e.target.value)}
                  placeholder="E.g., Meeting Notes"
                  className="mb-0"
                />
                <TextField
                  id="source-text-content"
                  label="Content"
                  multiline
                  minRows={5}
                  maxRows={10}
                  value={newSourceTextContent}
                  onChange={(e) => setNewSourceTextContent(e.target.value)}
                  placeholder="Paste or type your text here..."
                  className="mb-0"
                />
              </div>
            )}

            {(groups ?? []).length > 0 && (
              <div className="mt-4 flex flex-col gap-2">
                <MenuLabel>Add to group</MenuLabel>
                <SelectList
                  options={(groups ?? []).map((group) => ({
                    id: group.id,
                    label: group.title,
                    icon: <FolderIcon className="size-4" />,
                  }))}
                  selectedId={newSourceGroupId}
                  onSelect={setNewSourceGroupId}
                  emptyText="No groups available"
                />
              </div>
            )}
          </div>

          {newSourceLinkError && (
            <div className="mt-4 text-sm font-medium text-red-500">{newSourceLinkError}</div>
          )}
        </Modal>
      )}

      {isWebSearchModalOpen && (
        <WebSearchSourcesModal
          isOpen={isWebSearchModalOpen}
          notebookId={notebookId}
          groups={groups ?? []}
          existingLinks={existingLinks}
          onClose={() => setIsWebSearchModalOpen(false)}
          onSourcesAdded={() => onSourcesChange?.()}
        />
      )}

      {isNewGroupModalOpen && (
        <Modal
          isOpen={isNewGroupModalOpen}
          onClose={() => {
            if (creatingGroup) return;
            setIsNewGroupModalOpen(false);
            setNewGroupTitle("");
            clearCreateGroupError();
          }}
          closeOnOutsideClick={!creatingGroup}
          closeOnEscape={!creatingGroup}
          title="New group"
          onSubmit={() => {
            if (newGroupTitle.trim() && !creatingGroup) void handleCreateGroup();
          }}
          actions={
            <div className="flex w-full justify-end gap-3">
              <Button
                variant="secondary"
                onClick={() => {
                  setIsNewGroupModalOpen(false);
                  setNewGroupTitle("");
                  clearCreateGroupError();
                }}
                disabled={creatingGroup}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleCreateGroup}
                disabled={!newGroupTitle.trim() || creatingGroup}
                icon={creatingGroup ? <Spinner /> : <AddIcon />}
              >
                {creatingGroup ? "Creating" : "Create"}
              </Button>
            </div>
          }
        >
          <div className="space-y-3">
            <TextField
              id="source-group-title"
              label="Name your group"
              type="text"
              value={newGroupTitle}
              onChange={(e) => {
                setNewGroupTitle(e.target.value);
                if (createGroupError) clearCreateGroupError();
              }}
              placeholder="e.g., Background, Methods, Results…"
              autoFocus
              className="mb-0"
            />
            {createGroupError && (
              <Alert
                variant="danger"
                message={createGroupError.message || "We couldn't create this group."}
              />
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
