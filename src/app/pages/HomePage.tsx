import { motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";

import { DitherHalftoneBackground, NotebookCard, TopBar } from "@/components";
import {
  AddIcon,
  DeleteIcon,
  DotsVerticalIcon,
  EditIcon,
  FireIcon,
  FolderAddIcon,
  FolderIcon,
  NotebookIcon,
  RestartIcon,
  SearchIcon,
} from "@/components/icons";
import {
  DEFAULT_SHOW_FOLDER_NOTEBOOKS,
  getSortedItems,
  SHOW_FOLDER_NOTEBOOKS_KEY,
  SORT_LABELS,
  type SortOption,
  type ViewMode,
  VIEW_MODE_KEY,
} from "@/components/settings";
import {
  Button,
  CardSkeleton,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  Divider,
  IconButton,
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  Select,
  Skeleton,
  SORT_SELECT_OPTIONS,
  TextField,
  Tooltip,
} from "@/components/ui";
import {
  useAccessibility,
  useAuth,
  useFetch,
  useGreeting,
  useMediaQuery,
  useStoredValue,
} from "@/hooks";
import type { Folder, Notebook, NotebooksPageResponse } from "@/interfaces";
import { panelSwitchTransition } from "@/lib/motion";
import { cn } from "@/lib/utils";

import { CreateNotebookModal, DeleteFolderModal, FolderModal } from "./home/HomeModals";

const SEARCH_PAGE_SIZE = 20;
const NOTEBOOK_DRAG_THRESHOLD_PX = 6;
const NARROW_WINDOW_WIDTH = 1024;
const EMPTY_FOLDERS: Folder[] = [];
const EMPTY_NOTEBOOKS: Notebook[] = [];

type NotebookDragState = {
  id: string;
  x: number;
  y: number;
  targetFolderId: string | null | undefined;
};

export default function HomePage() {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { effectiveReducedMotion } = useAccessibility();
  const { greeting, subtitle } = useGreeting();

  const {
    data: notebooks,
    loading: notebooksLoading,
    error: notebooksError,
    refetch: refetchNotebooks,
  } = useFetch<Notebook[]>("/notebooks");
  const {
    data: folders,
    loading: foldersLoading,
    refetch: refetchFolders,
  } = useFetch<Folder[]>("/folders");

  const { value: globalSort, setValue: setGlobalSort } = useStoredValue<SortOption>(
    "globalSortPreference",
    "Newest",
  );
  const { value: globalNotebookViewMode } = useStoredValue<ViewMode>(VIEW_MODE_KEY, "grid");
  const { value: showFolderNotebooks } = useStoredValue<boolean>(
    SHOW_FOLDER_NOTEBOOKS_KEY,
    DEFAULT_SHOW_FOLDER_NOTEBOOKS,
  );

  const [isCreateNotebookOpen, setIsCreateNotebookOpen] = useState(false);
  const [newNotebookTitle, setNewNotebookTitle] = useState("");

  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false);
  const [folderTitle, setFolderTitle] = useState("");
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [folderToDelete, setFolderToDelete] = useState<Folder | null>(null);

  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [showAllNotebooks, setShowAllNotebooks] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const folderItems = folders ?? EMPTY_FOLDERS;
  const allNotebooks = notebooks ?? EMPTY_NOTEBOOKS;

  const foldersById = useMemo(() => {
    const map = new Map<string, Folder>();
    for (const folder of folderItems) {
      map.set(folder.id, folder);
    }
    return map;
  }, [folderItems]);

  const activeFolder = activeFolderId ? foldersById.get(activeFolderId) : undefined;

  const {
    loading: creatingNotebook,
    error: createNotebookError,
    clearError: clearCreateNotebookError,
    refetch: createNotebook,
  } = useFetch<Notebook>(
    "/notebooks",
    {
      method: "POST",
      data: activeFolder
        ? { title: newNotebookTitle, folderId: activeFolder.id }
        : { title: newNotebookTitle },
      onSuccess: (notebook) => {
        useFetch.clearCache("/notebooks");
        setNewNotebookTitle("");
        setIsCreateNotebookOpen(false);
        navigate(`/notebook/${notebook.id}`);
      },
      onError: (error) => {
        console.error("Error creating notebook:", error.message);
      },
    },
    false,
  );

  const {
    loading: creatingFolder,
    error: createFolderError,
    clearError: clearCreateFolderError,
    refetch: createFolder,
  } = useFetch<Folder>(
    "/folders",
    {
      method: "POST",
      data: { title: folderTitle.trim() },
      onSuccess: () => {
        useFetch.clearCache("/folders");
        void refetchFolders(true, false);
        setIsFolderModalOpen(false);
        setFolderTitle("");
      },
    },
    false,
  );

  const {
    loading: updatingFolder,
    error: updateFolderError,
    clearError: clearUpdateFolderError,
    refetch: updateFolder,
  } = useFetch<Folder>(
    editingFolderId ? `/folders/${editingFolderId}` : "",
    {
      method: "PATCH",
      data: { title: folderTitle.trim() },
      onSuccess: () => {
        useFetch.clearCache("/folders");
        void refetchFolders(true, false);
        setIsFolderModalOpen(false);
        setFolderTitle("");
        setEditingFolderId(null);
      },
    },
    false,
  );

  const {
    loading: deletingFolder,
    error: deleteFolderError,
    clearError: clearDeleteFolderError,
    refetch: executeDeleteFolder,
  } = useFetch(
    folderToDelete ? `/folders/${folderToDelete.id}` : "",
    {
      method: "DELETE",
      onSuccess: () => {
        useFetch.clearCache("/folders");
        useFetch.clearCache("/notebooks");
        void refetchFolders(true, false);
        void refetchNotebooks(true, false);
        if (folderToDelete && activeFolderId === folderToDelete.id) {
          setActiveFolderId(null);
        }
        setFolderToDelete(null);
      },
    },
    false,
  );

  const [notebookDrag, setNotebookDrag] = useState<NotebookDragState | null>(null);
  const notebookDragRef = useRef<NotebookDragState | null>(null);
  const notebookDragStartRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const [moveTarget, setMoveTarget] = useState<{
    notebookId: string;
    folderId: string | null;
  } | null>(null);
  const [pendingMoves, setPendingMoves] = useState<Record<string, string | null>>({});

  const { refetch: moveNotebook } = useFetch<Notebook>(
    "/notebooks",
    {
      method: "PUT",
      data: moveTarget
        ? {
            id: moveTarget.notebookId,
            folderId: moveTarget.folderId,
            removeFolder: moveTarget.folderId === null,
          }
        : undefined,
      onSuccess: () => {
        useFetch.clearCache("/notebooks");
        setMoveTarget(null);
        refetchNotebooks(true, false);
      },
      onError: (error) => {
        console.error("Error moving notebook:", error.message);
        const notebookId = moveTarget?.notebookId;
        if (notebookId) {
          setPendingMoves((prev) => {
            const next = { ...prev };
            delete next[notebookId];
            return next;
          });
        }
        setMoveTarget(null);
      },
    },
    false,
  );

  useEffect(() => {
    if (moveTarget) moveNotebook();
  }, [moveTarget, moveNotebook]);

  useEffect(() => {
    setPendingMoves((prev) => {
      const entries = Object.entries(prev);
      if (entries.length === 0) return prev;
      const next = { ...prev };
      let changed = false;
      for (const [id, folderId] of entries) {
        const notebook = (notebooks ?? []).find((n) => n.id === id);
        if (!notebook || (notebook.folderId ?? null) === folderId) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [notebooks]);

  const getEffectiveFolderId = useCallback(
    (notebook: Notebook): string | null =>
      Object.prototype.hasOwnProperty.call(pendingMoves, notebook.id)
        ? pendingMoves[notebook.id]
        : (notebook.folderId ?? null),
    [pendingMoves],
  );

  const notebookViewMode = globalNotebookViewMode || "grid";
  const sortBy = globalSort || "Newest";

  const isNarrowWindow = useMediaQuery(NARROW_WINDOW_WIDTH - 1);
  const gridColumns = isNarrowWindow ? 2 : 3;
  const MAX_NOTEBOOK_ITEMS = notebookViewMode === "grid" ? gridColumns * 3 : 8;

  const notebooksByFolder = useMemo(() => {
    const map = new Map<string, Notebook[]>();
    for (const notebook of allNotebooks) {
      const folderId = getEffectiveFolderId(notebook);
      if (!folderId) continue;
      const list = map.get(folderId) ?? [];
      list.push(notebook);
      map.set(folderId, list);
    }
    return map;
  }, [allNotebooks, getEffectiveFolderId]);

  const rootNotebooks = useMemo(() => {
    const homeNotebooks = showFolderNotebooks
      ? allNotebooks
      : allNotebooks.filter((notebook) => !getEffectiveFolderId(notebook));
    return homeNotebooks;
  }, [allNotebooks, showFolderNotebooks, getEffectiveFolderId]);

  const filteredNotebooks = useMemo(() => {
    if (activeFolder) {
      return getSortedItems(notebooksByFolder.get(activeFolder.id) ?? [], sortBy);
    }
    return getSortedItems(rootNotebooks, sortBy);
  }, [activeFolder, rootNotebooks, notebooksByFolder, sortBy]);

  const displayedNotebooks = showAllNotebooks
    ? filteredNotebooks
    : filteredNotebooks.slice(0, MAX_NOTEBOOK_ITEMS);
  const hasMoreNotebooks = filteredNotebooks.length > MAX_NOTEBOOK_ITEMS;

  const allNotebooksRef = useRef(allNotebooks);
  allNotebooksRef.current = allNotebooks;
  const getEffectiveFolderIdRef = useRef(getEffectiveFolderId);
  getEffectiveFolderIdRef.current = getEffectiveFolderId;

  const handleNotebookPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, notebook: Notebook) => {
      if (e.button !== 0 || e.pointerType === "touch") return;
      if ((e.target as HTMLElement).closest("button")) return;
      notebookDragStartRef.current = { id: notebook.id, x: e.clientX, y: e.clientY };
    },
    [],
  );

  const endNotebookDrag = useCallback((commit: boolean) => {
    const current = notebookDragRef.current;
    notebookDragStartRef.current = null;
    if (!current) return;

    const suppressNextClick = (ev: MouseEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
    };
    window.addEventListener("click", suppressNextClick, { capture: true, once: true });
    window.setTimeout(() => {
      window.removeEventListener("click", suppressNextClick, { capture: true });
    }, 0);

    notebookDragRef.current = null;
    setNotebookDrag(null);
    document.body.classList.remove("dragging");

    if (commit && current.targetFolderId !== undefined) {
      const notebook = allNotebooksRef.current.find((n) => n.id === current.id);
      if (notebook && getEffectiveFolderIdRef.current(notebook) !== current.targetFolderId) {
        setPendingMoves((prev) => ({ ...prev, [current.id]: current.targetFolderId! }));
        setMoveTarget({ notebookId: current.id, folderId: current.targetFolderId });
      }
    }
  }, []);

  useEffect(() => {
    const getDropTarget = (x: number, y: number, notebookId: string): string | null | undefined => {
      const el = document.elementFromPoint(x, y);
      const folderEl = el?.closest<HTMLElement>("[data-drop-folder-id]");
      let target: string | null | undefined = undefined;
      if (folderEl?.dataset.dropFolderId) {
        target = folderEl.dataset.dropFolderId;
      } else if (el?.closest("[data-drop-folder-root]")) {
        target = null;
      }
      if (target === undefined) return undefined;
      const notebook = allNotebooksRef.current.find((n) => n.id === notebookId);
      if (!notebook || getEffectiveFolderIdRef.current(notebook) === target) return undefined;
      return target;
    };

    const handlePointerMove = (e: PointerEvent) => {
      const start = notebookDragStartRef.current;
      if (start && !notebookDragRef.current) {
        const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y);
        if (moved >= NOTEBOOK_DRAG_THRESHOLD_PX) {
          const targetFolderId = getDropTarget(e.clientX, e.clientY, start.id);
          notebookDragRef.current = {
            id: start.id,
            x: e.clientX,
            y: e.clientY,
            targetFolderId,
          };
          setNotebookDrag(notebookDragRef.current);
          document.body.classList.add("dragging");
        }
        return;
      }

      const current = notebookDragRef.current;
      if (current) {
        const targetFolderId = getDropTarget(e.clientX, e.clientY, current.id);
        if (
          targetFolderId !== current.targetFolderId ||
          e.clientX !== current.x ||
          e.clientY !== current.y
        ) {
          notebookDragRef.current = {
            ...current,
            x: e.clientX,
            y: e.clientY,
            targetFolderId,
          };
          setNotebookDrag(notebookDragRef.current);
        }
      }
    };

    const handlePointerUp = () => endNotebookDrag(true);
    const handleCancel = () => endNotebookDrag(false);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && notebookDragRef.current) {
        e.preventDefault();
        endNotebookDrag(false);
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handleCancel);
    window.addEventListener("blur", handleCancel);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handleCancel);
      window.removeEventListener("blur", handleCancel);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.classList.remove("dragging");
    };
  }, [endNotebookDrag]);

  const draggingNotebook = notebookDrag
    ? (allNotebooks.find((n) => n.id === notebookDrag.id) ?? null)
    : null;
  const dragGhost =
    notebookDrag && draggingNotebook ? (
      <div
        className={cn(
          "pointer-events-none fixed z-50 flex items-center gap-1.5 rounded-xs border border-gray-200 bg-white px-2 py-1 text-xs font-medium text-gray-700 shadow-sm dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200",
          {
            "opacity-100": notebookDrag.targetFolderId !== undefined,
            "opacity-60": notebookDrag.targetFolderId === undefined,
          },
        )}
        style={{
          left: notebookDrag.x,
          top: notebookDrag.y,
          transform: "translate(-50%, calc(-100% - 8px))",
        }}
      >
        <span className="shrink-0 text-blue-600 dark:text-blue-400 [&>svg]:size-3.5 [&>svg]:shrink-0">
          <NotebookIcon />
        </span>
        <span className="max-w-44 min-w-0 truncate">{draggingNotebook.title}</span>
      </div>
    ) : null;

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [searchPage, setSearchPage] = useState(0);
  const [searchItems, setSearchItems] = useState<Notebook[]>([]);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [isSearching, setIsSearching] = useState(false);

  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchHasMoreRef = useRef(true);
  const searchLoadingRef = useRef(false);

  const searchOnSuccessRef = useRef<(data: NotebooksPageResponse) => void>(undefined);
  searchOnSuccessRef.current = (data) => {
    setIsSearching(false);
    setSearchHasMore(data.hasMore);
    searchHasMoreRef.current = data.hasMore;
    setSearchItems((prev) => (searchPage === 0 ? data.notebooks : [...prev, ...data.notebooks]));
  };

  const searchParams = useMemo(() => {
    const params: Record<string, string> = {
      limit: String(SEARCH_PAGE_SIZE),
      offset: String(searchPage * SEARCH_PAGE_SIZE),
      sort: sortBy,
    };
    if (debouncedQuery) params.search = debouncedQuery;
    return params;
  }, [searchPage, sortBy, debouncedQuery]);

  const {
    loading: searchLoading,
    error: searchError,
    refetch: refetchSearch,
  } = useFetch<NotebooksPageResponse>(
    "/notebooks/page",
    {
      params: searchParams,
      skipCache: true,
      onSuccess: (data) => searchOnSuccessRef.current?.(data),
      onError: () => {
        setIsSearching(false);
      },
    },
    Boolean(debouncedQuery),
  );

  searchLoadingRef.current = searchLoading;

  const isSearchActive = query.trim().length > 0;

  const handleSearch = useCallback((newQuery: string) => {
    setQuery(newQuery);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);

    if (!newQuery.trim()) {
      setIsSearching(false);
      setDebouncedQuery("");
      setSearchPage(0);
      setSearchItems([]);
      searchHasMoreRef.current = true;
      return;
    }

    setIsSearching(true);
    searchDebounceRef.current = setTimeout(() => {
      setSearchPage(0);
      setSearchItems([]);
      searchHasMoreRef.current = true;
      setDebouncedQuery(newQuery);
    }, 300);
  }, []);

  const searchSentinelRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && searchHasMoreRef.current && !searchLoadingRef.current) {
          setSearchPage((prev) => prev + 1);
        }
      },
      { threshold: 0.1, rootMargin: "0px 0px 400px 0px" },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, []);

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "instant" });
  }, [activeFolderId, isSearchActive]);

  const handleOpenFolder = useCallback((folderId: string) => {
    setQuery("");
    setIsSearching(false);
    setDebouncedQuery("");
    setShowAllNotebooks(false);
    setActiveFolderId(folderId);
  }, []);

  const handleExitFolder = useCallback(() => {
    setQuery("");
    setIsSearching(false);
    setDebouncedQuery("");
    setShowAllNotebooks(false);
    setActiveFolderId(null);
  }, []);

  const handleSortChange = useCallback(
    (nextSort: SortOption) => {
      if (nextSort === sortBy) return;
      setGlobalSort(nextSort);
      if (debouncedQuery) {
        setSearchPage(0);
        setSearchItems([]);
        searchHasMoreRef.current = true;
      }
    },
    [sortBy, setGlobalSort, debouncedQuery],
  );

  const handleSaveFolder = () => {
    if (editingFolderId) {
      updateFolder();
    } else {
      createFolder();
    }
  };

  const handleCreateFolder = () => {
    setEditingFolderId(null);
    setFolderTitle("");
    clearCreateFolderError();
    clearUpdateFolderError();
    setIsFolderModalOpen(true);
  };

  const handleEditFolder = (folder: Folder) => {
    setEditingFolderId(folder.id);
    setFolderTitle(folder.title);
    clearCreateFolderError();
    clearUpdateFolderError();
    setIsFolderModalOpen(true);
  };

  const handleCloseFolderModal = () => {
    setIsFolderModalOpen(false);
    setEditingFolderId(null);
    setFolderTitle("");
    clearCreateFolderError();
    clearUpdateFolderError();
  };

  const hasFolders = folderItems.length > 0;
  const firstName = currentUser?.name?.split(" ")[0] || "User";

  const notebookGridClassName =
    notebookViewMode === "grid"
      ? "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
      : "flex flex-col gap-2.5";

  const topBarTitle = activeFolder ? (
    <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
      <button
        type="button"
        onClick={handleExitFolder}
        className="hidden shrink-0 cursor-pointer text-xs font-medium tracking-wide text-gray-500 uppercase transition-colors hover:text-blue-600 md:block dark:text-gray-400 dark:hover:text-blue-400"
      >
        Home /{" "}
      </button>
      <span className="truncate text-lg font-semibold text-gray-900 dark:text-white">
        {activeFolder.title}
      </span>
    </div>
  ) : (
    "Home"
  );

  const viewKey = isSearchActive ? "search" : (activeFolder?.id ?? "root");

  const sectionTitle = isSearchActive
    ? "Search results"
    : activeFolder
      ? activeFolder.title
      : `${greeting}, ${firstName}`;

  const sectionDescription = isSearchActive
    ? !isSearching && !searchLoading && !searchError
      ? `${searchItems.length}${searchHasMore ? "+" : ""} matching ${searchItems.length === 1 && !searchHasMore ? "notebook" : "notebooks"} for "${query.trim()}"`
      : `Searching notebooks for "${query.trim()}"...`
    : activeFolder
      ? notebooksLoading
        ? "Loading notebooks..."
        : filteredNotebooks.length === 0
          ? "No notebooks in this folder yet."
          : filteredNotebooks.length === 1
            ? "1 notebook in this folder."
            : `${filteredNotebooks.length} notebooks in this folder.`
      : subtitle;

  return (
    <div className="flex h-screen max-h-full w-full flex-col">
      <title>{activeFolder ? `${activeFolder.title} - Home - Escruta` : "Home - Escruta"}</title>
      <TopBar title={topBarTitle} />

      <div ref={containerRef} className="relative flex-1 overflow-hidden">
        <DitherHalftoneBackground
          variant="home"
          interactionTargetRef={containerRef}
          className="hidden lg:block"
        />

        <div ref={scrollContainerRef} className="relative z-10 h-full w-full overflow-y-scroll">
          <div className="mx-auto flex min-h-full max-w-5xl flex-col border-gray-200 bg-white md:flex-row md:border-x dark:border-gray-800 dark:bg-gray-950">
            <aside className="sticky top-0 z-20 flex shrink-0 flex-col gap-2 border-b border-gray-200 bg-white p-2 md:w-56 md:gap-4 md:self-start md:border-b-0 md:p-3 dark:border-gray-800 dark:bg-gray-950">
              <TextField
                id="home-search"
                value={query}
                onChange={(e) => handleSearch(e.target.value)}
                onClear={() => handleSearch("")}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && query) {
                    e.preventDefault();
                    handleSearch("");
                  }
                }}
                placeholder="Search notebooks..."
                ariaLabel="Search notebooks"
                autoComplete="off"
                className="h-8 py-1 text-xs"
                search
              />

              <nav
                aria-label="Library navigation"
                className="flex items-center gap-1 overflow-x-auto md:flex-col md:items-stretch md:gap-4"
              >
                <div className="flex shrink-0 items-center gap-1 md:flex-col md:items-stretch">
                  <span className="hidden px-3 pb-1 text-[11px] font-semibold tracking-wider text-gray-400 uppercase md:block dark:text-gray-500">
                    Library
                  </span>
                  <button
                    type="button"
                    data-drop-folder-root="true"
                    onClick={handleExitFolder}
                    aria-current={!activeFolder && !isSearchActive ? "page" : undefined}
                    className={cn(
                      "flex shrink-0 cursor-pointer items-center justify-between gap-2 rounded-xs px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors duration-150 select-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none focus-visible:ring-inset dark:focus-visible:ring-blue-400",
                      notebookDrag?.targetFolderId === null
                        ? "bg-blue-50 text-blue-700 ring-1 ring-blue-400 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-blue-500"
                        : !activeFolder && !isSearchActive
                          ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                          : "text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-gray-100",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <NotebookIcon className="size-4 shrink-0" />
                      <span className="truncate">Notebooks</span>
                    </span>
                    {!notebooksLoading && !notebooksError && (
                      <span className="text-xs font-normal text-gray-400 tabular-nums dark:text-gray-500">
                        {rootNotebooks.length}
                      </span>
                    )}
                  </button>
                </div>

                <div
                  aria-hidden="true"
                  className="mx-1 h-5 w-px shrink-0 bg-gray-200 md:hidden dark:bg-gray-800"
                />

                <div className="flex shrink-0 items-center gap-1 md:flex-col md:items-stretch">
                  <div className="hidden items-center justify-between px-3 pb-1 md:flex">
                    <span className="text-[11px] font-semibold tracking-wider text-gray-400 uppercase dark:text-gray-500">
                      Folders
                    </span>
                    <Tooltip text="New folder" position="right">
                      <IconButton
                        icon={<FolderAddIcon className="size-3.5" />}
                        onClick={handleCreateFolder}
                        variant="ghost"
                        size="sm"
                        ariaLabel="New folder"
                        className="-my-1 -mr-1.5 size-6"
                      />
                    </Tooltip>
                  </div>

                  {foldersLoading && !folders ? (
                    <div className="hidden flex-col gap-1 px-2 md:flex">
                      <Skeleton variant="rectangle" height={32} />
                      <Skeleton variant="rectangle" height={32} />
                    </div>
                  ) : hasFolders ? (
                    folderItems.map((folder) => {
                      const active = activeFolder?.id === folder.id && !isSearchActive;
                      const isDropTarget = notebookDrag?.targetFolderId === folder.id;
                      const count = (notebooksByFolder.get(folder.id) ?? []).length;

                      return (
                        <ContextMenu key={folder.id}>
                          <ContextMenuTrigger>
                            <button
                              type="button"
                              data-drop-folder-id={folder.id}
                              onClick={() => handleOpenFolder(folder.id)}
                              aria-current={active ? "page" : undefined}
                              title={folder.title}
                              className={cn(
                                "flex shrink-0 cursor-pointer items-center justify-between gap-2 rounded-xs px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors duration-150 select-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none focus-visible:ring-inset dark:focus-visible:ring-blue-400",
                                isDropTarget
                                  ? "bg-blue-50 text-blue-700 ring-1 ring-blue-400 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-blue-500"
                                  : active
                                    ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-gray-100",
                              )}
                            >
                              <span className="flex min-w-0 items-center gap-2.5">
                                <FolderIcon className="size-4 shrink-0" />
                                <span className="max-w-36 truncate md:max-w-none">
                                  {folder.title}
                                </span>
                              </span>
                              <span className="text-xs font-normal text-gray-400 tabular-nums dark:text-gray-500">
                                {count}
                              </span>
                            </button>
                          </ContextMenuTrigger>
                          <ContextMenuContent>
                            <ContextMenuItem
                              icon={<EditIcon className="size-4" />}
                              label="Rename folder"
                              onClick={() => handleEditFolder(folder)}
                            />
                            <ContextMenuItem
                              icon={<DeleteIcon className="size-4" />}
                              label="Delete folder"
                              variant="danger"
                              onClick={() => setFolderToDelete(folder)}
                            />
                          </ContextMenuContent>
                        </ContextMenu>
                      );
                    })
                  ) : (
                    <button
                      type="button"
                      onClick={handleCreateFolder}
                      className="hidden cursor-pointer items-center gap-2.5 rounded-xs px-3 py-2 text-sm font-medium text-gray-500 transition-colors duration-150 hover:bg-gray-100 hover:text-gray-900 md:flex dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
                    >
                      <FolderAddIcon className="size-4 shrink-0" />
                      <span>New folder</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleCreateFolder}
                    aria-label="New folder"
                    className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xs px-3 py-2 text-sm font-medium whitespace-nowrap text-gray-600 transition-colors duration-150 hover:bg-gray-100 hover:text-gray-900 md:hidden dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-gray-100"
                  >
                    <FolderAddIcon className="size-4 shrink-0" />
                    <span>New folder</span>
                  </button>
                </div>
              </nav>
            </aside>

            <main className="flex min-w-0 flex-1 flex-col gap-6 p-4 md:border-l md:border-gray-200 md:p-6 dark:border-gray-800">
              <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <h2 className="truncate text-base font-semibold text-gray-900 dark:text-gray-100">
                      {sectionTitle}
                    </h2>
                    {activeFolder && !isSearchActive && (
                      <Menu>
                        <Tooltip text="Folder options" position="top">
                          <MenuTrigger>
                            <IconButton
                              icon={<DotsVerticalIcon />}
                              size="sm"
                              ariaLabel="Folder options"
                              variant="ghost"
                              className="size-6"
                            />
                          </MenuTrigger>
                        </Tooltip>
                        <MenuContent align="left">
                          <MenuItem
                            icon={<EditIcon className="size-4" />}
                            label="Rename folder"
                            onClick={() => handleEditFolder(activeFolder)}
                          />
                          <MenuItem
                            icon={<DeleteIcon className="size-4" />}
                            label="Delete folder"
                            variant="danger"
                            onClick={() => setFolderToDelete(activeFolder)}
                          />
                        </MenuContent>
                      </Menu>
                    )}
                  </div>
                  <p className="text-sm leading-relaxed text-gray-500 dark:text-gray-400">
                    {sectionDescription}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2 self-start">
                  <Select
                    variant="compact"
                    size="sm"
                    options={SORT_SELECT_OPTIONS}
                    value={sortBy}
                    onChange={handleSortChange}
                    heading="Sort by"
                    ariaLabel={`Sort notebooks: ${SORT_LABELS[sortBy]}`}
                    align="right"
                  />
                  <Button
                    icon={<AddIcon className="size-4" />}
                    variant="primary"
                    size="sm"
                    onClick={() => setIsCreateNotebookOpen(true)}
                  >
                    New notebook
                  </Button>
                </div>
              </header>

              <Divider className="-mx-4 my-0 md:-mx-6" />

              {notebookDrag && (
                <p className="-mt-2 text-xs font-medium text-blue-600 dark:text-blue-400">
                  {activeFolder
                    ? "Drop on Notebooks or another folder in the sidebar to move."
                    : "Drop on a folder in the sidebar to move."}
                </p>
              )}

              <motion.div
                key={viewKey}
                initial={effectiveReducedMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={effectiveReducedMotion ? { duration: 0 } : panelSwitchTransition}
                className="flex flex-col gap-4"
              >
                {isSearchActive ? (
                  isSearching || (searchLoading && searchItems.length === 0) ? (
                    <div className={notebookGridClassName}>
                      {Array.from({ length: gridColumns * 2 }).map((_, i) => (
                        <CardSkeleton key={i} viewMode={notebookViewMode} />
                      ))}
                    </div>
                  ) : searchError ? (
                    <div className="flex w-full flex-col items-center justify-center gap-2 rounded-xs border border-red-200 bg-red-50/50 px-6 py-10 text-center dark:border-red-900/60 dark:bg-red-950/20">
                      <div className="flex size-10 items-center justify-center rounded-xs bg-red-100 text-red-500 dark:bg-red-900/40 dark:text-red-400">
                        <FireIcon className="size-5" />
                      </div>
                      <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                        We couldn't search your notebooks
                      </h3>
                      <p className="max-w-sm text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                        {searchError.message}
                      </p>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="mt-2"
                        icon={<RestartIcon className="size-4" />}
                        onClick={() => void refetchSearch(true, true)}
                      >
                        Try again
                      </Button>
                    </div>
                  ) : searchItems.length > 0 ? (
                    <>
                      <div className={notebookGridClassName}>
                        {searchItems.map((notebook) => (
                          <NotebookCard
                            key={notebook.id}
                            notebook={notebook}
                            viewMode={notebookViewMode}
                            folders={folders ?? undefined}
                            folderTitle={
                              notebook.folderId
                                ? foldersById.get(notebook.folderId)?.title
                                : undefined
                            }
                            onChange={() => {
                              void refetchNotebooks(true, false);
                              setSearchPage(0);
                              void refetchSearch(true, false);
                            }}
                          />
                        ))}
                      </div>
                      {searchLoading && (
                        <div className={notebookGridClassName}>
                          {Array.from({ length: gridColumns }).map((_, i) => (
                            <CardSkeleton key={`more-${i}`} viewMode={notebookViewMode} />
                          ))}
                        </div>
                      )}
                      <div ref={searchSentinelRef} className="h-px" />
                    </>
                  ) : (
                    <div className="flex w-full flex-col items-center justify-center gap-2 rounded-xs border border-gray-200 bg-gray-50/50 px-6 py-12 text-center dark:border-gray-800 dark:bg-gray-900/30">
                      <div className="flex size-10 items-center justify-center rounded-xs border border-gray-200 bg-white text-gray-400 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-500">
                        <SearchIcon className="size-4" />
                      </div>
                      <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                        No matches found
                      </h3>
                      <p className="max-w-sm text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                        No notebooks match "{query.trim()}". Try a different search term.
                      </p>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="mt-2"
                        onClick={() => handleSearch("")}
                      >
                        Clear search
                      </Button>
                    </div>
                  )
                ) : notebooksLoading ? (
                  <div className={notebookGridClassName}>
                    {Array.from({ length: gridColumns * 2 }).map((_, i) => (
                      <CardSkeleton key={i} viewMode={notebookViewMode} />
                    ))}
                  </div>
                ) : notebooksError ? (
                  <div className="flex w-full flex-col items-center justify-center gap-2 rounded-xs border border-red-200 bg-red-50/50 px-6 py-12 text-center dark:border-red-900/60 dark:bg-red-950/20">
                    <div className="flex size-10 items-center justify-center rounded-xs bg-red-100 text-red-500 dark:bg-red-900/40 dark:text-red-400">
                      <FireIcon className="size-5" />
                    </div>
                    <h4 className="text-sm font-semibold text-red-600 dark:text-red-400">
                      We couldn't load your notebooks
                    </h4>
                    <p className="max-w-md text-xs leading-relaxed text-gray-600 dark:text-gray-400">
                      {notebooksError.message}
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="mt-2"
                      icon={<RestartIcon className="size-4" />}
                      onClick={() => {
                        void refetchNotebooks(true, true);
                        void refetchFolders(true, false);
                      }}
                    >
                      Try again
                    </Button>
                  </div>
                ) : !activeFolder && allNotebooks.length === 0 ? (
                  <div className="flex w-full flex-col items-center justify-center gap-2 rounded-xs border border-gray-200 bg-gray-50/50 px-6 py-14 text-center dark:border-gray-800 dark:bg-gray-900/30">
                    <div className="mb-1 flex size-10 items-center justify-center rounded-xs border border-gray-200 bg-white text-gray-500 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
                      <NotebookIcon className="size-5" />
                    </div>
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                      No notebooks yet
                    </h3>
                    <p className="max-w-sm text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                      Notebooks bring your sources and AI-powered insights together in one place.
                      Create your first one to get started.
                    </p>
                    <Button
                      icon={<AddIcon className="size-4" />}
                      variant="primary"
                      size="sm"
                      className="mt-3"
                      onClick={() => setIsCreateNotebookOpen(true)}
                    >
                      Create your first notebook
                    </Button>
                  </div>
                ) : filteredNotebooks.length > 0 ? (
                  <>
                    <div className={notebookGridClassName}>
                      {displayedNotebooks.map((notebook) => {
                        const effectiveFolderId = getEffectiveFolderId(notebook);
                        return (
                          <NotebookCard
                            key={notebook.id}
                            notebook={notebook}
                            viewMode={notebookViewMode}
                            folders={folders ?? undefined}
                            folderTitle={
                              !activeFolder && effectiveFolderId
                                ? foldersById.get(effectiveFolderId)?.title
                                : undefined
                            }
                            isDragging={notebookDrag?.id === notebook.id}
                            onPointerDown={hasFolders ? handleNotebookPointerDown : undefined}
                            onChange={() => refetchNotebooks(true, false)}
                          />
                        );
                      })}
                    </div>
                    {hasMoreNotebooks && (
                      <button
                        type="button"
                        className="mt-1 w-full cursor-pointer rounded-xs border border-gray-200 bg-gray-50/50 px-4 py-2 text-xs font-medium text-gray-700 transition-colors hover:border-gray-300 hover:bg-gray-100 dark:border-gray-800 dark:bg-gray-900/30 dark:text-gray-300 dark:hover:border-gray-700 dark:hover:bg-gray-800/60"
                        onClick={() => setShowAllNotebooks((prev) => !prev)}
                      >
                        {showAllNotebooks
                          ? "Show less"
                          : `Show all ${filteredNotebooks.length} notebooks`}
                      </button>
                    )}
                  </>
                ) : activeFolder ? (
                  <div className="flex w-full flex-col items-center justify-center gap-2 rounded-xs border border-gray-200 bg-gray-50/50 px-6 py-12 text-center dark:border-gray-800 dark:bg-gray-900/30">
                    <div className="mb-1 flex size-10 items-center justify-center rounded-xs border border-gray-200 bg-white text-gray-400 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-500">
                      <FolderIcon className="size-4" />
                    </div>
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                      "{activeFolder.title}" is empty
                    </h3>
                    <p className="max-w-sm text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                      Create a new notebook here or drag one from your library onto this folder.
                    </p>
                    <Button
                      icon={<AddIcon className="size-4" />}
                      variant="primary"
                      size="sm"
                      className="mt-2"
                      onClick={() => setIsCreateNotebookOpen(true)}
                    >
                      New notebook
                    </Button>
                  </div>
                ) : (
                  <div className="flex w-full flex-col items-center justify-center gap-2 rounded-xs border border-gray-200 bg-gray-50/50 px-6 py-10 text-center dark:border-gray-800 dark:bg-gray-900/30">
                    <div className="mb-1 flex size-10 items-center justify-center rounded-xs border border-gray-200 bg-white text-gray-400 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-500">
                      <FolderIcon className="size-4" />
                    </div>
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                      All notebooks are in folders
                    </h3>
                    <p className="max-w-md text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                      Select a folder in the sidebar to view them, or create a new notebook outside
                      a folder.
                    </p>
                  </div>
                )}
              </motion.div>
            </main>
          </div>
        </div>

        <CreateNotebookModal
          isOpen={isCreateNotebookOpen}
          onClose={() => {
            setIsCreateNotebookOpen(false);
            setNewNotebookTitle("");
            clearCreateNotebookError();
          }}
          title={newNotebookTitle}
          onTitleChange={(val) => {
            setNewNotebookTitle(val);
            if (createNotebookError) clearCreateNotebookError();
          }}
          activeFolder={activeFolder}
          creating={creatingNotebook}
          error={createNotebookError}
          onCreate={() => void createNotebook()}
        />

        <FolderModal
          isOpen={isFolderModalOpen}
          isEditing={Boolean(editingFolderId)}
          title={folderTitle}
          onTitleChange={(val) => {
            setFolderTitle(val);
            if (createFolderError) clearCreateFolderError();
            if (updateFolderError) clearUpdateFolderError();
          }}
          saving={creatingFolder || updatingFolder}
          error={editingFolderId ? updateFolderError : createFolderError}
          onClose={handleCloseFolderModal}
          onSave={handleSaveFolder}
        />

        <DeleteFolderModal
          folder={folderToDelete}
          deleting={deletingFolder}
          error={deleteFolderError}
          onClose={() => {
            setFolderToDelete(null);
            clearDeleteFolderError();
          }}
          onConfirm={() => void executeDeleteFolder()}
        />

        {dragGhost}
      </div>
    </div>
  );
}
