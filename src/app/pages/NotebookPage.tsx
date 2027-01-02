import { memo, useEffect, useState, useRef, useCallback, useMemo } from "react";
import { useLoaderData, useSearchParams } from "react-router";

import {
  DitherHalftoneBackground,
  SourcesCard,
  NotesCard,
  ChatCard,
  NoteEditor,
  SourceViewer,
  ToolsCard,
  TopBar,
  ConversationHistory,
} from "@/components";
import { OverviewPanel } from "@/components/chat/OverviewPanel";
import {
  NoteIcon,
  MindMapIcon,
  StudyIcon,
  CardIcon,
  QuestionnaireIcon,
  ChatIcon,
  BookOpenIcon,
  SplitIcon,
  FileTextIcon,
  ToolsIcon,
  CloseIcon,
  ChevronIcon,
} from "@/components/icons";
import {
  AI_AUTO_SELECT_NEW_SOURCES_KEY,
  DEFAULT_AI_SETTINGS,
  DEFAULT_WORKSPACE_SETTINGS,
  WORKSPACE_AUTO_SPLIT_KEY,
  WORKSPACE_DEFAULT_SIDEBAR_TAB_KEY,
  WORKSPACE_RESTORE_TABS_KEY,
  WORKSPACE_SIDEBAR_BEHAVIOR_KEY,
  type SidebarBehavior,
  type SidebarTabId,
} from "@/components/settings";
import { ToolResultTab } from "@/components/tools";
import {
  Spinner,
  ChromeTabs,
  SideNav,
  ContextMenuItem,
  IconButton,
  Menu,
  MenuTrigger,
  MenuContent,
  MenuLabel,
  MenuItem,
} from "@/components/ui";
import {
  useFetch,
  useStoredValue,
  useRealtimeEvent,
  useRealtimeReconnect,
  useShortcut,
  useShortcuts,
} from "@/hooks";
import type {
  ChatMode,
  Note,
  Source,
  Notebook,
  NotebookContent,
  JobType,
  JobStatus,
  GenerationJob,
  Conversation,
  ConversationStatus,
} from "@/interfaces";
import {
  isMacDesktop,
  onCloseTabRequest,
  onPreviousTabRequest,
  onReopenClosedTabRequest,
} from "@/lib/desktop";
import { isJobType } from "@/lib/notifications";
import { readStoredValue, writeStoredValue } from "@/lib/storage";
import { getSourceIcon } from "@/lib/utils";
import { cn } from "@/lib/utils";

import { NotebookErrorState } from "./notebook/NotebookStates";
import { RenameNotebookModal } from "./notebook/RenameNotebookModal";

const COLLAPSED_SIDE_PANEL_PX = 72;
const MIN_SIDE_PANEL_PX = 376;
const MAX_SIDE_PANEL_PX = 464;
const DEFAULT_SIDE_PANEL_PX = 376;
const MIN_CENTER_PANEL_PX = 400;
const MIN_SPLIT_PERCENT = 30;
const MAX_SPLIT_PERCENT = 70;
const TAB_DRAG_THRESHOLD_PX = 4;
const MAX_RECENTLY_CLOSED_TABS = 10;

type TabKind = "chat" | "source" | "note" | "tool";
const NEW_CHAT_ID = "__new_chat__";

type TabDescriptor = {
  kind: TabKind;
  refId: string;
  seq: number;
  title: string;
  source?: Source | undefined;
  note?: Note | undefined;
  toolType?: JobType | undefined;
  initialChatMode?: ChatMode | undefined;
  initialChatPrompt?: string | undefined;
};

type SplitState = { leftKey: string; rightKey: string; rightGroup: string[] };

const TOOL_META: Record<JobType, { title: string; icon: React.ReactNode }> = {
  MIND_MAP: { title: "Mind Map", icon: <MindMapIcon /> },
  STUDY_GUIDE: { title: "Study Guide", icon: <StudyIcon /> },
  FLASHCARDS: { title: "Flashcards", icon: <CardIcon /> },
  QUESTIONNAIRE: { title: "Questionnaire", icon: <QuestionnaireIcon /> },
};

const tabKey = (t: TabDescriptor) => `${t.kind}:${t.seq}`;

function getTabIcon(tab: TabDescriptor) {
  switch (tab.kind) {
    case "chat":
      return <ChatIcon />;
    case "source":
      return tab.source ? getSourceIcon(tab.source.type) : null;
    case "note":
      return <NoteIcon />;
    case "tool":
      return tab.toolType ? TOOL_META[tab.toolType].icon : null;
  }
}

function normalizeSidePanelWidth(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < MIN_SIDE_PANEL_PX) {
    return DEFAULT_SIDE_PANEL_PX;
  }
  return Math.min(MAX_SIDE_PANEL_PX, Math.max(MIN_SIDE_PANEL_PX, Math.round(value)));
}

function getMaxSidePanelPx(containerWidth: number): number {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) {
    return MAX_SIDE_PANEL_PX;
  }
  return Math.max(
    MIN_SIDE_PANEL_PX,
    Math.min(MAX_SIDE_PANEL_PX, containerWidth - MIN_CENTER_PANEL_PX),
  );
}

function sanitizeTabs(tabs: TabDescriptor[]): TabDescriptor[] {
  return tabs.map((t) => ({
    ...t,
    source: t.source ? { ...t.source, content: undefined } : undefined,
    note: t.note ? { ...t.note, content: "" } : undefined,
    initialChatMode: undefined,
    initialChatPrompt: undefined,
  }));
}

function readStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = readStoredValue(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function isTabDescriptor(value: unknown): value is TabDescriptor {
  if (!value || typeof value !== "object") return false;
  const tab = value as Partial<TabDescriptor>;
  if (
    (tab.kind !== "chat" && tab.kind !== "source" && tab.kind !== "note" && tab.kind !== "tool") ||
    typeof tab.refId !== "string" ||
    typeof tab.seq !== "number" ||
    typeof tab.title !== "string"
  ) {
    return false;
  }
  switch (tab.kind) {
    case "chat":
      return true;
    case "source":
      return tab.source !== undefined && tab.source !== null;
    case "note":
      return tab.note !== undefined && tab.note !== null;
    case "tool":
      return isJobType(tab.toolType);
  }
}

function readRecentlyClosedTabs(notebookId: string): TabDescriptor[] {
  const stored = readStoredJson<unknown>(`notebookClosedTabs-${notebookId}`, []);
  if (!Array.isArray(stored)) return [];
  return stored.filter(isTabDescriptor).slice(0, MAX_RECENTLY_CLOSED_TABS);
}

const EMPTY_SOURCES: Source[] = [];

interface NotebookSidebarProps {
  notebookId: string;
  sources: Source[];
  isLoading: boolean;
  selectedSourceIds: string[];
  currentConversationId: string | null;
  activeToolJobId: string | null;
  conversationsRefreshKey: number;
  seenConversationId: string | null;
  notesRefreshKey: number;
  collapsed: boolean;
  defaultActiveTab: SidebarTabId;
  onCollapsedChange: (collapsed: boolean) => void;
  onNewChat: () => void;
  onOpenSource: (source: Source) => void;
  onOpenNote: (note: Note) => void;
  onSelectConversation: (id: string, title: string) => void;
  onToggleSource: (sourceId: string) => void;
  onSelectAllSources: (ids: string[]) => void;
  onClearSourceSelection: () => void;
  onSourcesChange: () => void;
  onReviewWithTutor: (concepts: string[]) => void;
  onOpenToolJob: (job: GenerationJob) => void;
  onOverviewGeneratingChange: (isGenerating: boolean) => void;
  onConversationRenamed: (conversation: Conversation) => void;
  onConversationDeleted: (conversation: Conversation) => void;
  onNoteRenamed: (note: Note) => void;
  onNoteDeleted: (note: Note) => void;
  onToolJobRenamed: (job: GenerationJob) => void;
  onToolJobDeleted: (jobId: string) => void;
}

const NotebookSidebar = memo(function NotebookSidebar({
  notebookId,
  sources,
  isLoading,
  selectedSourceIds,
  currentConversationId,
  activeToolJobId,
  conversationsRefreshKey,
  seenConversationId,
  notesRefreshKey,
  collapsed,
  defaultActiveTab,
  onCollapsedChange,
  onNewChat,
  onOpenSource,
  onOpenNote,
  onSelectConversation,
  onToggleSource,
  onSelectAllSources,
  onClearSourceSelection,
  onSourcesChange,
  onReviewWithTutor,
  onOpenToolJob,
  onOverviewGeneratingChange,
  onConversationRenamed,
  onConversationDeleted,
  onNoteRenamed,
  onNoteDeleted,
  onToolJobRenamed,
  onToolJobDeleted,
}: NotebookSidebarProps) {
  const readySourcesCount = useMemo(
    () => sources.filter((s) => s.status === "READY").length,
    [sources],
  );

  const overviewContent = useMemo(
    () => (
      <OverviewPanel
        notebookId={notebookId}
        readySourcesCount={readySourcesCount}
        sources={sources}
        selectedSourceIds={selectedSourceIds}
        onReviewWithTutor={onReviewWithTutor}
        onOpenToolJob={onOpenToolJob}
        onGeneratingChange={onOverviewGeneratingChange}
      />
    ),
    [
      notebookId,
      readySourcesCount,
      sources,
      selectedSourceIds,
      onReviewWithTutor,
      onOpenToolJob,
      onOverviewGeneratingChange,
    ],
  );

  const conversationsContent = useMemo(
    () => (
      <ConversationHistory
        notebookId={notebookId}
        currentConversationId={currentConversationId}
        refreshTrigger={conversationsRefreshKey}
        seenConversationId={seenConversationId}
        onSelectConversation={onSelectConversation}
        onConversationRenamed={onConversationRenamed}
        onConversationDeleted={onConversationDeleted}
        onNewConversation={onNewChat}
      />
    ),
    [
      notebookId,
      currentConversationId,
      conversationsRefreshKey,
      seenConversationId,
      onSelectConversation,
      onConversationRenamed,
      onConversationDeleted,
      onNewChat,
    ],
  );

  const sourcesContent = useMemo(
    () => (
      <SourcesCard
        notebookId={notebookId}
        sources={sources}
        isLoading={isLoading}
        onSourceSelect={onOpenSource}
        selectedSourceIds={selectedSourceIds}
        onToggleSource={onToggleSource}
        onSelectAll={onSelectAllSources}
        onClearSelection={onClearSourceSelection}
        onSourcesChange={onSourcesChange}
      />
    ),
    [
      notebookId,
      sources,
      isLoading,
      onOpenSource,
      selectedSourceIds,
      onToggleSource,
      onSelectAllSources,
      onClearSourceSelection,
      onSourcesChange,
    ],
  );

  const notesContent = useMemo(
    () => (
      <NotesCard
        notebookId={notebookId}
        onNoteSelect={onOpenNote}
        onNoteRenamed={onNoteRenamed}
        onNoteDeleted={onNoteDeleted}
        refreshTrigger={notesRefreshKey}
      />
    ),
    [notebookId, onOpenNote, onNoteRenamed, onNoteDeleted, notesRefreshKey],
  );

  const toolsContent = useMemo(
    () => (
      <ToolsCard
        notebookId={notebookId}
        sources={sources}
        selectedSourceIds={selectedSourceIds}
        activeToolJobId={activeToolJobId}
        onOpenToolJob={onOpenToolJob}
        onToolJobRenamed={onToolJobRenamed}
        onToolJobDeleted={onToolJobDeleted}
      />
    ),
    [
      notebookId,
      sources,
      selectedSourceIds,
      activeToolJobId,
      onOpenToolJob,
      onToolJobRenamed,
      onToolJobDeleted,
    ],
  );

  const items = useMemo(
    () => [
      {
        id: "overview",
        label: "Overview",
        icon: <BookOpenIcon />,
        content: overviewContent,
        eagerMount: true,
      },
      {
        id: "conversations",
        label: "History",
        icon: <ChatIcon />,
        content: conversationsContent,
      },
      {
        id: "sources",
        label: "Sources",
        icon: <FileTextIcon />,
        content: sourcesContent,
      },
      {
        id: "notes",
        label: "Notes",
        icon: <NoteIcon />,
        content: notesContent,
      },
      {
        id: "tools",
        label: "Tools",
        icon: <ToolsIcon />,
        content: toolsContent,
      },
    ],
    [overviewContent, conversationsContent, sourcesContent, notesContent, toolsContent],
  );

  const handleToggleCollapse = useCallback(() => {
    onCollapsedChange(!collapsed);
  }, [onCollapsedChange, collapsed]);

  return (
    <SideNav
      className="h-full"
      onNewChat={onNewChat}
      collapsed={collapsed}
      onCollapsedChange={onCollapsedChange}
      onToggleCollapse={handleToggleCollapse}
      items={items}
      defaultActiveTab={defaultActiveTab}
    />
  );
});

interface TabPaneContentProps {
  tab: TabDescriptor;
  tabKeyStr: string;
  notebookId: string;
  isActive: boolean;
  isVisible: boolean;
  sources: Source[];
  selectedSourceIds: string[];
  isOverviewGenerating: boolean;
  onSourceSelectFromChat: (sourceId: string) => void;
  onConversationCreated: (tabKeyStr: string, conversationId: string) => void;
  onTabTitleChange: (tabKeyStr: string, title: string) => void;
  onConversationCompleted: () => void;
  onConversationSeen: (conversationId: string) => void;
  onConversationStateChange: (
    id: string,
    state: { status: ConversationStatus; hasUnseenReply: boolean },
  ) => void;
  onToolJobStatusChange: (jobId: string, status: JobStatus) => void;
  onCloseTab: (tabKeyStr: string) => void;
  onSourceDeleted: (tabKeyStr: string) => void;
  onNoteUpdated: (tabKeyStr: string, updatedNote: Note) => void;
  onNoteDeleted: (tabKeyStr: string) => void;
  onNoteCreated: () => void;
  onOpenToolJob: (job: GenerationJob) => void;
}

const TabPaneContent = memo(
  function TabPaneContent({
    tab,
    tabKeyStr,
    notebookId,
    isActive,
    isVisible,
    sources,
    selectedSourceIds,
    isOverviewGenerating,
    onSourceSelectFromChat,
    onConversationCreated,
    onTabTitleChange,
    onConversationCompleted,
    onConversationSeen,
    onConversationStateChange,
    onToolJobStatusChange,
    onCloseTab,
    onSourceDeleted,
    onNoteUpdated,
    onNoteDeleted,
    onNoteCreated,
    onOpenToolJob,
  }: TabPaneContentProps) {
    const handleClose = useCallback(() => onCloseTab(tabKeyStr), [onCloseTab, tabKeyStr]);
    const handleSourceDelete = useCallback(
      () => onSourceDeleted(tabKeyStr),
      [onSourceDeleted, tabKeyStr],
    );
    const handleConvCreated = useCallback(
      (id: string) => onConversationCreated(tabKeyStr, id),
      [onConversationCreated, tabKeyStr],
    );
    const handleTitleChange = useCallback(
      (title: string) => onTabTitleChange(tabKeyStr, title),
      [onTabTitleChange, tabKeyStr],
    );
    const handleNoteUpdate = useCallback(
      (updatedNote: Note) => onNoteUpdated(tabKeyStr, updatedNote),
      [onNoteUpdated, tabKeyStr],
    );
    const handleNoteDelete = useCallback(
      () => onNoteDeleted(tabKeyStr),
      [onNoteDeleted, tabKeyStr],
    );

    switch (tab.kind) {
      case "chat":
        return (
          <ChatCard
            notebookId={notebookId}
            sources={sources}
            selectedSourceIds={selectedSourceIds}
            isOverviewGenerating={isOverviewGenerating}
            onSourceSelect={onSourceSelectFromChat}
            autoFocus={isActive}
            initialConversationId={tab.refId === NEW_CHAT_ID ? null : tab.refId}
            initialConversationTitle={tab.refId === NEW_CHAT_ID ? null : tab.title}
            initialMode={tab.initialChatMode}
            initialPrompt={tab.initialChatPrompt}
            onConversationCreated={handleConvCreated}
            onTitleChange={handleTitleChange}
            onConversationCompleted={onConversationCompleted}
            onConversationSeen={onConversationSeen}
            onConversationStateChange={onConversationStateChange}
            onNoteCreated={onNoteCreated}
          />
        );
      case "source":
        if (!tab.source) return null;
        return (
          <SourceViewer
            notebookId={notebookId}
            source={tab.source}
            isActive={isVisible}
            isFocused={isActive}
            handleCloseSource={handleClose}
            onSourceDelete={handleSourceDelete}
            className="h-full"
          />
        );
      case "note":
        if (!tab.note) return null;
        return (
          <NoteEditor
            note={tab.note}
            className="h-full"
            handleCloseNote={handleClose}
            onNoteUpdated={handleNoteUpdate}
            onNoteDeleted={handleNoteDelete}
          />
        );
      case "tool":
        if (!tab.toolType) return null;
        return (
          <ToolResultTab
            notebookId={notebookId}
            jobId={tab.refId}
            toolType={tab.toolType}
            title={tab.title}
            sources={sources}
            selectedSourceIds={selectedSourceIds}
            onClose={handleClose}
            onTitleChange={handleTitleChange}
            onStatusChange={onToolJobStatusChange}
            onOpenNewJob={onOpenToolJob}
          />
        );
    }
  },
  (prev, next) => {
    if (
      prev.tabKeyStr !== next.tabKeyStr ||
      prev.notebookId !== next.notebookId ||
      prev.tab.kind !== next.tab.kind
    ) {
      return false;
    }

    switch (next.tab.kind) {
      case "source":
        return (
          prev.isVisible === next.isVisible &&
          prev.isActive === next.isActive &&
          prev.tab.source === next.tab.source
        );
      case "note":
        return prev.isVisible === next.isVisible && prev.tab.note === next.tab.note;
      case "tool":
        return (
          prev.isVisible === next.isVisible &&
          prev.tab.refId === next.tab.refId &&
          prev.tab.toolType === next.tab.toolType &&
          prev.tab.title === next.tab.title &&
          prev.sources === next.sources &&
          prev.selectedSourceIds === next.selectedSourceIds
        );
      case "chat":
        if (!prev.isVisible && !next.isVisible && prev.tab === next.tab) {
          return true;
        }
        return (
          prev.isActive === next.isActive &&
          prev.isVisible === next.isVisible &&
          prev.tab === next.tab &&
          prev.sources === next.sources &&
          prev.selectedSourceIds === next.selectedSourceIds &&
          prev.isOverviewGenerating === next.isOverviewGenerating
        );
    }
  },
);

export default function NotebookPage() {
  const notebookId: string = useLoaderData();
  return <NotebookPageContent key={notebookId} notebookId={notebookId} />;
}

function NotebookPageContent({ notebookId }: { notebookId: string }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const validNotebookId = notebookId !== "null" && notebookId !== "undefined" ? notebookId : null;
  const {
    data: notebook,
    loading,
    error,
    refetch: refetchNotebook,
  } = useFetch<NotebookContent>(
    validNotebookId ? `/notebooks/${validNotebookId}` : "",
    {
      onError: (error) => {
        console.error("Error fetching notebook:", error.message);
      },
    },
    Boolean(validNotebookId),
  );

  const [isRenameModalOpen, setIsRenameModalOpen] = useState<boolean>(false);
  const [newTitle, setNewTitle] = useState<string>("");
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [notesRefreshKey, setNotesRefreshKey] = useState<number>(0);
  const [conversationsRefreshKey, setConversationsRefreshKey] = useState<number>(0);
  const [seenConversationId, setSeenConversationId] = useState<string | null>(null);
  const [conversationStates, setConversationStates] = useState<
    Record<string, { status: ConversationStatus; hasUnseenReply: boolean }>
  >({});
  const [toolJobStates, setToolJobStates] = useState<Record<string, JobStatus>>({});
  const [isOverviewGenerating, setIsOverviewGenerating] = useState<boolean>(false);
  const { value: restoreOpenTabs } = useStoredValue<boolean>(
    WORKSPACE_RESTORE_TABS_KEY,
    DEFAULT_WORKSPACE_SETTINGS.restoreOpenTabs,
  );
  const { value: sidebarBehavior } = useStoredValue<SidebarBehavior>(
    WORKSPACE_SIDEBAR_BEHAVIOR_KEY,
    DEFAULT_WORKSPACE_SETTINGS.sidebarBehavior,
  );
  const { value: defaultSidebarTab } = useStoredValue<SidebarTabId>(
    WORKSPACE_DEFAULT_SIDEBAR_TAB_KEY,
    DEFAULT_WORKSPACE_SETTINGS.defaultSidebarTab,
  );
  const { value: autoSplitContent } = useStoredValue<boolean>(
    WORKSPACE_AUTO_SPLIT_KEY,
    DEFAULT_WORKSPACE_SETTINGS.autoSplitContent,
  );
  const { value: autoSelectNewSources } = useStoredValue<boolean>(
    AI_AUTO_SELECT_NEW_SOURCES_KEY,
    DEFAULT_AI_SETTINGS.autoSelectNewSources,
  );

  const [leftPanelWidth, setLeftPanelWidth] = useState<number>(() =>
    normalizeSidePanelWidth(
      readStoredJson<number>("notebookLeftPanelWidth", DEFAULT_SIDE_PANEL_PX),
    ),
  );
  const { value: persistedLeftCollapsed, setValue: setPersistedLeftCollapsed } =
    useStoredValue<boolean>("notebookLeftCollapsed", false);
  const [sessionLeftCollapsed, setSessionLeftCollapsed] = useState<boolean>(() => {
    if (sidebarBehavior === "expanded") return false;
    if (sidebarBehavior === "collapsed") return true;
    return persistedLeftCollapsed;
  });
  const isLeftCollapsed =
    sidebarBehavior === "remember" ? persistedLeftCollapsed : sessionLeftCollapsed;
  const setIsLeftCollapsed = useCallback(
    (next: boolean) => {
      if (sidebarBehavior === "remember") {
        setPersistedLeftCollapsed(next);
      } else {
        setSessionLeftCollapsed(next);
      }
    },
    [sidebarBehavior, setPersistedLeftCollapsed],
  );
  const normalizedLeftPanelWidth = normalizeSidePanelWidth(leftPanelWidth);
  const leftDragStartWidthRef = useRef<number>(normalizedLeftPanelWidth);
  const [containerWidth, setContainerWidth] = useState<number>(0);
  const [activeResizer, setActiveResizer] = useState<"left" | "split" | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const [splitRatio, setSplitRatio] = useState<number>(() =>
    readStoredJson<number>("notebookSplitRatio", 50),
  );
  const [splitState, setSplitState] = useState<SplitState | null>(() =>
    restoreOpenTabs ? readStoredJson<SplitState | null>(`notebookSplit-${notebookId}`, null) : null,
  );

  type TabDragState = { id: string; side: "left" | "right" | null };
  const [tabDrag, setTabDrag] = useState<TabDragState | null>(null);
  const tabDragRef = useRef<TabDragState | null>(null);
  const dragPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragGhostRef = useRef<HTMLDivElement>(null);
  const tabDragStartRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const centerRef = useRef<HTMLDivElement>(null);
  const placeTabRef = useRef<(id: string, side: "left" | "right") => void>(() => {});

  const initialPersistedRef = useRef<{
    tabs: TabDescriptor[];
    activeKey: string | null;
  } | null>(null);
  if (initialPersistedRef.current === null) {
    initialPersistedRef.current = {
      tabs: restoreOpenTabs
        ? readStoredJson<TabDescriptor[]>(`notebookTabs-${notebookId}`, [])
        : [],
      activeKey: restoreOpenTabs
        ? readStoredJson<string | null>(`notebookActiveTab-${notebookId}`, null)
        : null,
    };
  }
  const [tabs, setTabs] = useState<TabDescriptor[]>(() => {
    const persisted = initialPersistedRef.current?.tabs;
    if (restoreOpenTabs && persisted && persisted.length > 0) return persisted;
    return [{ kind: "chat", refId: NEW_CHAT_ID, seq: 0, title: "New conversation" }];
  });
  const [activeTabKey, setActiveTabKey] = useState<string>(() => {
    const persisted = initialPersistedRef.current?.tabs;
    const persistedActive = initialPersistedRef.current?.activeKey;
    if (
      restoreOpenTabs &&
      persistedActive &&
      persisted?.some((t) => tabKey(t) === persistedActive)
    ) {
      return persistedActive;
    }
    if (restoreOpenTabs && persisted && persisted.length > 0) {
      return tabKey(persisted[0]);
    }
    return tabKey({
      kind: "chat",
      refId: NEW_CHAT_ID,
      seq: 0,
      title: "",
    });
  });
  const [recentlyClosed, setRecentlyClosed] = useState<TabDescriptor[]>(() =>
    readRecentlyClosedTabs(notebookId),
  );
  const tabSeqRef = useRef<number>(
    restoreOpenTabs
      ? Math.max(0, ...(initialPersistedRef.current?.tabs ?? []).map((t) => t.seq ?? 0)) + 1
      : 1,
  );
  const mountedTabKeysRef = useRef<Set<string>>(new Set());

  const initialLoadRef = useRef(true);

  const activeExists = tabs.some((t) => tabKey(t) === activeTabKey);
  const effectiveActiveKey = activeExists ? activeTabKey : tabKey(tabs[0]);

  const handleSourceUpdated = useCallback(
    (event: { notebookId?: string; sourceId?: string; status?: string }) => {
      if (event?.notebookId === notebookId) {
        void refetchNotebook(true, false);
      }
    },
    [notebookId, refetchNotebook],
  );

  useRealtimeEvent("source.updated", handleSourceUpdated);

  useRealtimeReconnect(() => {
    if (sourcesRef.current?.some((s) => s.status === "PENDING")) {
      void refetchNotebook(true, false);
    }
  });

  const prevReadySourcesRef = useRef<string[]>([]);

  useEffect(() => {
    if (notebook?.sources) {
      const readyIds = notebook.sources.filter((s) => s.status === "READY").map((s) => s.id);
      if (initialLoadRef.current) {
        setSelectedSourceIds(readyIds);
        prevReadySourcesRef.current = readyIds;
        initialLoadRef.current = false;
      } else {
        setSelectedSourceIds((prev) => {
          const newlyReady = readyIds.filter((id) => !prevReadySourcesRef.current.includes(id));
          const validPrev = prev.filter((id) => readyIds.includes(id));
          const selectedNew = autoSelectNewSources ? newlyReady : [];

          if (selectedNew.length > 0 || validPrev.length !== prev.length) {
            return [...validPrev, ...selectedNew];
          }
          return prev;
        });
        prevReadySourcesRef.current = readyIds;
      }
    }
  }, [notebook, autoSelectNewSources]);

  const sourcesRef = useRef(notebook?.sources);
  sourcesRef.current = notebook?.sources;

  const handleToggleSource = useCallback((sourceId: string) => {
    setSelectedSourceIds((prev) =>
      prev.includes(sourceId) ? prev.filter((id) => id !== sourceId) : [...prev, sourceId],
    );
  }, []);

  const handleSelectAllSources = useCallback((ids: string[]) => {
    setSelectedSourceIds(ids);
  }, []);

  const handleClearSourceSelection = useCallback(() => {
    setSelectedSourceIds([]);
  }, []);

  const handleRefreshSources = useCallback(() => {
    refetchNotebook(true, false);
  }, [refetchNotebook]);

  const effectiveSplitState = useMemo<SplitState | null>(() => {
    if (!splitState) return null;
    const keys = tabs.map(tabKey);
    const shapeOk =
      Array.isArray(splitState.rightGroup) &&
      typeof splitState.leftKey === "string" &&
      typeof splitState.rightKey === "string";

    if (!shapeOk) {
      const rightGroup = keys.filter((k) => k !== effectiveActiveKey);
      return rightGroup.length > 0
        ? { leftKey: effectiveActiveKey, rightKey: rightGroup[0], rightGroup }
        : null;
    }

    const rightGroup = splitState.rightGroup.filter((k) => keys.includes(k));
    const leftGroup = keys.filter((k) => !rightGroup.includes(k));
    if (leftGroup.length === 0 || rightGroup.length === 0) {
      return null;
    }

    const leftKey = leftGroup.includes(splitState.leftKey)
      ? splitState.leftKey
      : leftGroup.includes(effectiveActiveKey)
        ? effectiveActiveKey
        : leftGroup[0];
    const rightKey = rightGroup.includes(splitState.rightKey)
      ? splitState.rightKey
      : rightGroup.includes(effectiveActiveKey)
        ? effectiveActiveKey
        : rightGroup[0];

    if (
      leftKey === splitState.leftKey &&
      rightKey === splitState.rightKey &&
      rightGroup.length === splitState.rightGroup.length
    ) {
      return splitState;
    }

    return { leftKey, rightKey, rightGroup };
  }, [splitState, tabs, effectiveActiveKey]);

  const selectTab = useCallback(
    (key: string) => {
      if (effectiveSplitState) {
        const inRight = effectiveSplitState.rightGroup.includes(key);
        const inLeft = !inRight && tabs.some((t) => tabKey(t) === key);
        if (inRight) {
          setSplitState({ ...effectiveSplitState, rightKey: key });
        } else if (inLeft) {
          setSplitState({ ...effectiveSplitState, leftKey: key });
        } else if (effectiveSplitState.rightGroup.includes(effectiveActiveKey)) {
          setSplitState({
            ...effectiveSplitState,
            rightGroup: [...effectiveSplitState.rightGroup, key],
            rightKey: key,
          });
        } else {
          setSplitState({ ...effectiveSplitState, leftKey: key });
        }
      }
      setActiveTabKey(key);
    },
    [effectiveSplitState, tabs, effectiveActiveKey],
  );

  const openTab = useCallback(
    (descriptor: Omit<TabDescriptor, "seq"> & { seq?: number }) => {
      const seq = descriptor.seq ?? tabSeqRef.current++;
      const candidate: TabDescriptor = { ...(descriptor as TabDescriptor), seq } as TabDescriptor;
      const candidateKey = tabKey(candidate);

      if (descriptor.kind === "chat" && descriptor.refId === NEW_CHAT_ID) {
        const existingNewChat = tabs.find((t) => t.kind === "chat" && t.refId === NEW_CHAT_ID);
        if (existingNewChat) {
          const existingKey = tabKey(existingNewChat);
          if (descriptor.initialChatPrompt || descriptor.initialChatMode) {
            setTabs((prev) =>
              prev.map((t) =>
                tabKey(t) === existingKey
                  ? {
                      ...t,
                      title: descriptor.title || t.title,
                      initialChatMode: descriptor.initialChatMode ?? t.initialChatMode,
                      initialChatPrompt: descriptor.initialChatPrompt ?? t.initialChatPrompt,
                    }
                  : t,
              ),
            );
          }
          selectTab(existingKey);
          return;
        }
      }

      const existingIndex = tabs.findIndex(
        (t) => t.kind === descriptor.kind && t.refId === descriptor.refId,
      );

      const shouldAutoSplit = autoSplitContent && descriptor.kind !== "chat";

      if (existingIndex >= 0) {
        const existingKey = tabKey(tabs[existingIndex]);
        setTabs((prev) => {
          const updated = [...prev];
          updated[existingIndex] = {
            ...prev[existingIndex],
            title: candidate.title || prev[existingIndex].title,
            source: candidate.source ?? prev[existingIndex].source,
            note: candidate.note ?? prev[existingIndex].note,
          };
          return updated;
        });

        if (shouldAutoSplit && !effectiveSplitState && existingKey !== effectiveActiveKey) {
          setSplitState({
            leftKey: effectiveActiveKey,
            rightKey: existingKey,
            rightGroup: [existingKey],
          });
          setActiveTabKey(existingKey);
        } else {
          selectTab(existingKey);
        }
        return;
      }

      setTabs((prev) => [...prev, candidate]);
      if (shouldAutoSplit) {
        if (!effectiveSplitState) {
          setSplitState({
            leftKey: effectiveActiveKey,
            rightKey: candidateKey,
            rightGroup: [candidateKey],
          });
        } else {
          setSplitState({
            ...effectiveSplitState,
            rightGroup: [...effectiveSplitState.rightGroup, candidateKey],
            rightKey: candidateKey,
          });
        }
        setActiveTabKey(candidateKey);
        return;
      }
      selectTab(candidateKey);
    },
    [tabs, selectTab, autoSplitContent, effectiveSplitState, effectiveActiveKey],
  );

  const openTabRef = useRef(openTab);
  openTabRef.current = openTab;

  const handleSourceSelectFromChat = useCallback(
    (sourceId: string) => {
      const found = sourcesRef.current?.find((s) => s.id === sourceId);
      const source: Source = found ?? {
        id: sourceId,
        notebookId,
        title: "",
        link: "",
        type: "Text",
        status: "READY",
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      openTabRef.current({
        kind: "source",
        refId: source.id,
        seq: tabSeqRef.current++,
        title: source.title,
        source,
      });
    },
    [notebookId],
  );

  const handleOpenSourceFromSidebar = useCallback((source: Source) => {
    openTabRef.current({ kind: "source", refId: source.id, title: source.title, source });
  }, []);

  const handleOpenNoteFromSidebar = useCallback((note: Note) => {
    openTabRef.current({ kind: "note", refId: note.id, title: note.title, note });
  }, []);

  const handleSelectConversationFromSidebar = useCallback((id: string, title: string) => {
    openTabRef.current({ kind: "chat", refId: id, title });
  }, []);

  const closeTab = useCallback(
    (key: string, options?: { remember?: boolean }) => {
      const idx = tabs.findIndex((t) => tabKey(t) === key);
      if (idx < 0) return;

      const closedTab = tabs[idx];
      if (closedTab && options?.remember !== false) {
        const [remembered] = sanitizeTabs([closedTab]);
        if (remembered) {
          setRecentlyClosed((prev) => [remembered, ...prev].slice(0, MAX_RECENTLY_CLOSED_TABS));
        }
      }

      mountedTabKeysRef.current.delete(key);
      const next = tabs.filter((t) => tabKey(t) !== key);

      if (next.length === 0) {
        const fresh: TabDescriptor = {
          kind: "chat",
          refId: NEW_CHAT_ID,
          seq: tabSeqRef.current++,
          title: "New conversation",
        };
        const freshKey = tabKey(fresh);
        setTabs([fresh]);
        setSplitState(null);
        setActiveTabKey(freshKey);
        return;
      }

      if (effectiveSplitState) {
        const prevRightGroup = effectiveSplitState.rightGroup;
        const prevLeftGroup = tabs.map(tabKey).filter((k) => !prevRightGroup.includes(k));
        const closingRight = prevRightGroup.includes(key);
        const nextRightGroup = prevRightGroup.filter((k) => k !== key);
        const nextLeftGroup = prevLeftGroup.filter((k) => k !== key);

        if (nextLeftGroup.length === 0 || nextRightGroup.length === 0) {
          const survivingVisibleKey =
            nextLeftGroup.length === 0 ? effectiveSplitState.rightKey : effectiveSplitState.leftKey;
          const fallbackKey = next.some((t) => tabKey(t) === survivingVisibleKey)
            ? survivingVisibleKey
            : tabKey(next[Math.min(idx, next.length - 1)]);
          setTabs(next);
          setSplitState(null);
          setActiveTabKey(fallbackKey);
          return;
        }

        let nextLeftKey = effectiveSplitState.leftKey;
        if (!closingRight && key === effectiveSplitState.leftKey) {
          const leftIdx = prevLeftGroup.indexOf(key);
          nextLeftKey = nextLeftGroup[Math.min(Math.max(0, leftIdx), nextLeftGroup.length - 1)];
        }

        let nextRightKey = effectiveSplitState.rightKey;
        if (closingRight && key === effectiveSplitState.rightKey) {
          const rightIdx = prevRightGroup.indexOf(key);
          nextRightKey = nextRightGroup[Math.min(Math.max(0, rightIdx), nextRightGroup.length - 1)];
        }

        const nextActiveKey =
          key === effectiveActiveKey
            ? closingRight
              ? nextRightKey
              : nextLeftKey
            : effectiveActiveKey;

        setTabs(next);
        setSplitState({
          leftKey: nextLeftKey,
          rightKey: nextRightKey,
          rightGroup: nextRightGroup,
        });
        if (nextActiveKey !== activeTabKey) {
          setActiveTabKey(nextActiveKey);
        }
        return;
      }

      setTabs(next);
      if (key === effectiveActiveKey) {
        const neighbour = next[Math.min(idx, next.length - 1)];
        const neighbourKey = tabKey(neighbour);
        setActiveTabKey(neighbourKey);
      }
    },
    [tabs, effectiveSplitState, effectiveActiveKey, activeTabKey],
  );

  const cycleTab = useCallback(
    (direction: 1 | -1) => {
      if (tabs.length <= 1) return;
      let list: string[];
      if (effectiveSplitState) {
        const rightGroup = effectiveSplitState.rightGroup.filter((k) =>
          tabs.some((t) => tabKey(t) === k),
        );
        const leftGroup = tabs.map(tabKey).filter((k) => !rightGroup.includes(k));
        if (rightGroup.includes(effectiveActiveKey)) {
          list = rightGroup.length > 1 ? rightGroup : tabs.map(tabKey);
        } else if (leftGroup.includes(effectiveActiveKey)) {
          list = leftGroup.length > 1 ? leftGroup : tabs.map(tabKey);
        } else {
          list = tabs.map(tabKey);
        }
      } else {
        list = tabs.map(tabKey);
      }
      if (list.length <= 1) return;
      const idx = list.indexOf(effectiveActiveKey);
      const current = idx >= 0 ? idx : 0;
      const next = (current + direction + list.length) % list.length;
      selectTab(list[next]);
    },
    [tabs, effectiveActiveKey, effectiveSplitState, selectTab],
  );

  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const closeTabRef = useRef(closeTab);
  closeTabRef.current = closeTab;
  const effectiveActiveKeyRef = useRef(effectiveActiveKey);
  effectiveActiveKeyRef.current = effectiveActiveKey;
  const cycleTabRef = useRef(cycleTab);
  cycleTabRef.current = cycleTab;
  const isLeftCollapsedRef = useRef(isLeftCollapsed);
  isLeftCollapsedRef.current = isLeftCollapsed;
  const recentlyClosedRef = useRef(recentlyClosed);
  recentlyClosedRef.current = recentlyClosed;

  const removeClosedTabs = useCallback((predicate: (tab: TabDescriptor) => boolean) => {
    setRecentlyClosed((prev) => {
      const next = prev.filter((tab) => !predicate(tab));
      return next.length === prev.length ? prev : next;
    });
  }, []);

  const reopenClosedTab = useCallback((index = 0) => {
    const entry = recentlyClosedRef.current[index];
    if (!entry) return;
    setRecentlyClosed((prev) => prev.filter((_, entryIndex) => entryIndex !== index));

    const descriptor: Omit<TabDescriptor, "seq"> = {
      kind: entry.kind,
      refId: entry.refId,
      title: entry.title,
      source: entry.source,
      note: entry.note,
      toolType: entry.toolType,
      initialChatMode: entry.initialChatMode,
      initialChatPrompt: entry.initialChatPrompt,
    };

    if (descriptor.kind === "source") {
      const freshSource = sourcesRef.current?.find((source) => source.id === descriptor.refId);
      if (freshSource) {
        descriptor.source = freshSource;
        descriptor.title = freshSource.title || descriptor.title;
      }
    }

    openTabRef.current(descriptor);
  }, []);
  const reopenClosedTabRef = useRef(reopenClosedTab);
  reopenClosedTabRef.current = reopenClosedTab;

  const lastPreviousTabAtRef = useRef(0);
  const previousTab = useCallback(() => {
    const now = performance.now();
    if (now - lastPreviousTabAtRef.current < 100) return;
    lastPreviousTabAtRef.current = now;
    cycleTabRef.current(-1);
  }, []);

  useEffect(() => onCloseTabRequest(() => closeTabRef.current(effectiveActiveKeyRef.current)), []);
  useEffect(() => onPreviousTabRequest(previousTab), [previousTab]);
  useEffect(() => onReopenClosedTabRequest(() => reopenClosedTabRef.current(0)), []);

  useShortcut(
    "close-tab",
    () => {
      closeTabRef.current(effectiveActiveKeyRef.current);
    },
    { global: true, enabled: !isMacDesktop },
  );

  const openNewChatTab = useCallback(() => {
    openTabRef.current({ kind: "chat", refId: NEW_CHAT_ID, title: "New conversation" });
  }, []);

  const handleReviewWithTutor = useCallback((concepts: string[]) => {
    const cleaned = concepts.map((c) => c.trim()).filter(Boolean);
    if (cleaned.length === 0) return;
    const preview = cleaned.slice(0, 6);
    const prompt =
      preview.length === 1
        ? `Help me review and truly understand "${preview[0]}" step by step based on the sources.`
        : `Help me review these concepts I've been struggling with, step by step based on the sources: ${preview.join(", ")}.`;
    const title =
      preview.length === 1
        ? `Review: ${preview[0].length > 36 ? `${preview[0].slice(0, 33).trim()}...` : preview[0]}`
        : "Review weak spots";
    openTabRef.current({
      kind: "chat",
      refId: NEW_CHAT_ID,
      title,
      initialChatMode: "LEARNING",
      initialChatPrompt: prompt,
    });
  }, []);

  const createChatTabSilent = useCallback(() => {
    const seq = tabSeqRef.current++;
    const candidate: TabDescriptor = {
      kind: "chat",
      refId: NEW_CHAT_ID,
      seq,
      title: "New conversation",
    };
    setTabs((prev) => [...prev, candidate]);
    return tabKey(candidate);
  }, []);

  const placeTab = useCallback(
    (id: string, side: "left" | "right") => {
      const keys = tabs.map(tabKey);
      if (!effectiveSplitState) {
        const others = keys.filter((k) => k !== id);
        const otherKey = others.length > 0 ? others[0] : createChatTabSilent();
        setSplitState(
          side === "left"
            ? { leftKey: id, rightKey: otherKey, rightGroup: [otherKey] }
            : { leftKey: otherKey, rightKey: id, rightGroup: [id] },
        );
      } else if (side === "right") {
        if (effectiveSplitState.rightGroup.includes(id)) {
          setSplitState({ ...effectiveSplitState, rightKey: id });
        } else {
          const rightGroup = [...effectiveSplitState.rightGroup, id];
          const leftGroup = keys.filter((k) => !rightGroup.includes(k));
          if (leftGroup.length === 0) {
            setSplitState(null);
          } else {
            const leftKey =
              effectiveSplitState.leftKey === id || !leftGroup.includes(effectiveSplitState.leftKey)
                ? leftGroup[0]
                : effectiveSplitState.leftKey;
            setSplitState({ leftKey, rightKey: id, rightGroup });
          }
        }
      } else {
        if (!effectiveSplitState.rightGroup.includes(id)) {
          setSplitState({ ...effectiveSplitState, leftKey: id });
        } else {
          const rightGroup = effectiveSplitState.rightGroup.filter((k) => k !== id);
          if (rightGroup.length === 0) {
            setSplitState(null);
          } else {
            const rightKey =
              effectiveSplitState.rightKey === id ? rightGroup[0] : effectiveSplitState.rightKey;
            setSplitState({ leftKey: id, rightKey, rightGroup });
          }
        }
      }
      setActiveTabKey(id);
    },
    [tabs, effectiveSplitState, createChatTabSilent],
  );
  placeTabRef.current = placeTab;

  useEffect(() => {
    if (restoreOpenTabs) {
      writeStoredValue(`notebookTabs-${notebookId}`, JSON.stringify(sanitizeTabs(tabs)));
    }
  }, [restoreOpenTabs, notebookId, tabs]);

  useEffect(() => {
    if (restoreOpenTabs) {
      writeStoredValue(`notebookActiveTab-${notebookId}`, JSON.stringify(effectiveActiveKey));
    }
  }, [restoreOpenTabs, notebookId, effectiveActiveKey]);

  useEffect(() => {
    if (restoreOpenTabs) {
      writeStoredValue(`notebookSplit-${notebookId}`, JSON.stringify(effectiveSplitState));
    }
  }, [restoreOpenTabs, notebookId, effectiveSplitState]);

  useEffect(() => {
    writeStoredValue(
      `notebookClosedTabs-${notebookId}`,
      JSON.stringify(sanitizeTabs(recentlyClosed)),
    );
  }, [notebookId, recentlyClosed]);

  useEffect(() => {
    if (activeResizer === null) {
      writeStoredValue("notebookLeftPanelWidth", JSON.stringify(normalizedLeftPanelWidth));
      writeStoredValue("notebookSplitRatio", JSON.stringify(splitRatio));
    }
  }, [activeResizer, normalizedLeftPanelWidth, splitRatio]);

  useEffect(() => {
    if (!notebook?.sources) return;
    setTabs((prev) => {
      let changed = false;
      const next = prev
        .map((t) => {
          if (t.kind !== "source" || !t.source) return t;
          const fresh = notebook.sources?.find((s) => s.id === t.source!.id);
          if (!fresh) {
            changed = true;
            return null;
          }
          if (
            fresh.title !== t.title ||
            fresh.status !== t.source.status ||
            fresh.updatedAt !== t.source.updatedAt
          ) {
            changed = true;
            return { ...t, title: fresh.title, source: fresh };
          }
          return t;
        })
        .filter((t): t is TabDescriptor => t !== null);
      return changed ? next : prev;
    });
  }, [notebook?.sources]);

  useEffect(() => {
    if (!notebook?.sources) return;
    const sourceIds = new Set(notebook.sources.map((source) => source.id));
    removeClosedTabs((tab) => tab.kind === "source" && !sourceIds.has(tab.refId));
  }, [notebook?.sources, removeClosedTabs]);

  const activeTab = useMemo(
    () => tabs.find((t) => tabKey(t) === activeTabKey) ?? tabs[0],
    [tabs, activeTabKey],
  );

  const currentConversationId = useMemo(() => {
    if (activeTab?.kind === "chat" && activeTab.refId !== NEW_CHAT_ID) return activeTab.refId;
    return null;
  }, [activeTab]);

  const activeToolJobId = useMemo(() => {
    if (activeTab?.kind === "tool") return activeTab.refId;
    return null;
  }, [activeTab]);

  useEffect(() => {
    if (effectiveSplitState !== splitState) {
      setSplitState(effectiveSplitState);
    }
  }, [effectiveSplitState, splitState, setSplitState]);
  const handleConversationCreated = useCallback((tabKeyStr: string, conversationId: string) => {
    setTabs((prev) =>
      prev.map((t) => {
        if (tabKey(t) !== tabKeyStr) return t;
        if (t.refId === conversationId && !t.initialChatPrompt) return t;
        return { ...t, refId: conversationId, initialChatPrompt: undefined };
      }),
    );
  }, []);

  const handleConversationCompleted = useCallback(() => {
    setConversationsRefreshKey((prev) => prev + 1);
  }, []);

  const handleConversationSeen = useCallback((conversationId: string) => {
    setSeenConversationId(conversationId);
    setConversationStates((prev) => {
      const current = prev[conversationId];
      if (!current || !current.hasUnseenReply) return prev;
      return {
        ...prev,
        [conversationId]: { ...current, hasUnseenReply: false },
      };
    });
  }, []);

  const handleConversationUpdated = useCallback(
    (event: {
      notebookId?: string;
      conversationId?: string;
      title?: string;
      status?: ConversationStatus;
      hasUnseenReply?: boolean;
    }) => {
      if (event?.notebookId !== notebookId || !event.conversationId) return;

      if (event.title) {
        setTabs((prev) =>
          prev.map((t) =>
            t.kind === "chat" && t.refId === event.conversationId && t.title !== event.title
              ? { ...t, title: event.title! }
              : t,
          ),
        );
      }

      setConversationStates((prev) => {
        const existing = prev[event.conversationId!];
        const status = event.status ?? existing?.status ?? "IDLE";
        const isCurrentActive = event.conversationId === currentConversationId;
        const hasUnseenReply = isCurrentActive
          ? false
          : (event.hasUnseenReply ?? existing?.hasUnseenReply ?? false);
        return {
          ...prev,
          [event.conversationId!]: { status, hasUnseenReply },
        };
      });
    },
    [notebookId, currentConversationId],
  );

  useRealtimeEvent("conversation.updated", handleConversationUpdated);

  const handleTabTitleChange = useCallback((tabKeyStr: string, title: string) => {
    if (!title) return;
    setTabs((prev) =>
      prev.map((t) => (tabKey(t) === tabKeyStr && t.title !== title ? { ...t, title } : t)),
    );
  }, []);

  const handleConversationStateChange = useCallback(
    (id: string, state: { status: ConversationStatus; hasUnseenReply: boolean }) => {
      setConversationStates((prev) => ({ ...prev, [id]: state }));
    },
    [],
  );

  const handleSourceDeleted = useCallback(
    (tabKeyStr: string) => {
      const closedTab = tabsRef.current.find((t) => tabKey(t) === tabKeyStr);
      closeTab(tabKeyStr, { remember: false });
      if (closedTab?.kind === "source") {
        removeClosedTabs((tab) => tab.kind === "source" && tab.refId === closedTab.refId);
      }
      refetchNotebook(true, false);
    },
    [closeTab, refetchNotebook, removeClosedTabs],
  );

  const handleNoteUpdated = useCallback((tabKeyStr: string, updatedNote: Note) => {
    setTabs((prev) =>
      prev.map((t) =>
        tabKey(t) === tabKeyStr ? { ...t, title: updatedNote.title, note: updatedNote } : t,
      ),
    );
    setNotesRefreshKey((prev) => prev + 1);
  }, []);

  const handleNoteDeleted = useCallback(
    (tabKeyStr: string) => {
      const closedTab = tabsRef.current.find((t) => tabKey(t) === tabKeyStr);
      closeTab(tabKeyStr, { remember: false });
      if (closedTab?.kind === "note") {
        removeClosedTabs((tab) => tab.kind === "note" && tab.refId === closedTab.refId);
      }
      setNotesRefreshKey((prev) => prev + 1);
    },
    [closeTab, removeClosedTabs],
  );

  const handleNoteCreated = useCallback(() => {
    setNotesRefreshKey((prev) => prev + 1);
  }, []);

  const handleNoteRenamedFromList = useCallback((updatedNote: Note) => {
    setTabs((prev) =>
      prev.map((t) =>
        t.kind === "note" && t.refId === updatedNote.id
          ? {
              ...t,
              title: updatedNote.title,
              note: t.note ? { ...t.note, ...updatedNote } : updatedNote,
            }
          : t,
      ),
    );
  }, []);

  const handleNoteDeletedFromList = useCallback(
    (note: Note) => {
      removeClosedTabs((tab) => tab.kind === "note" && tab.refId === note.id);
      const noteTab = tabsRef.current.find((t) => t.kind === "note" && t.refId === note.id);
      if (noteTab) closeTabRef.current(tabKey(noteTab), { remember: false });
    },
    [removeClosedTabs],
  );

  const handleConversationRenamed = useCallback((conversation: Conversation) => {
    setTabs((prev) =>
      prev.map((t) =>
        t.kind === "chat" && t.refId === conversation.id ? { ...t, title: conversation.title } : t,
      ),
    );
  }, []);

  const handleConversationDeletedFromList = useCallback(
    (conversation: Conversation) => {
      removeClosedTabs((tab) => tab.kind === "chat" && tab.refId === conversation.id);
      const convTab = tabsRef.current.find((t) => t.kind === "chat" && t.refId === conversation.id);
      if (convTab) closeTabRef.current(tabKey(convTab), { remember: false });
    },
    [removeClosedTabs],
  );

  const handleToolJobStatusChange = useCallback((jobId: string, status: JobStatus) => {
    setToolJobStates((prev) => (prev[jobId] === status ? prev : { ...prev, [jobId]: status }));
  }, []);

  const handleOpenToolJob = useCallback((job: GenerationJob) => {
    setToolJobStates((prev) => ({ ...prev, [job.id]: job.status }));
    openTabRef.current({
      kind: "tool",
      refId: job.id,
      title: job.title,
      toolType: job.type,
    });
  }, []);

  const handleToolJobRenamed = useCallback((updatedJob: GenerationJob) => {
    setTabs((prev) =>
      prev.map((t) =>
        t.kind === "tool" && t.refId === updatedJob.id ? { ...t, title: updatedJob.title } : t,
      ),
    );
  }, []);

  const handleToolJobDeleted = useCallback(
    (jobId: string) => {
      removeClosedTabs((tab) => tab.kind === "tool" && tab.refId === jobId);
      const toolTab = tabsRef.current.find((t) => t.kind === "tool" && t.refId === jobId);
      if (toolTab) closeTabRef.current(tabKey(toolTab), { remember: false });
    },
    [removeClosedTabs],
  );

  const handleToolRealtimeUpdated = useCallback(
    (event: { notebookId?: string; jobId?: string; title?: string; status?: JobStatus }) => {
      if (event?.notebookId !== notebookId || !event.jobId) return;
      if (event.status) {
        setToolJobStates((prev) => ({ ...prev, [event.jobId!]: event.status! }));
      }
      if (event.title) {
        setTabs((prev) =>
          prev.map((t) =>
            t.kind === "tool" && t.refId === event.jobId && t.title !== event.title
              ? { ...t, title: event.title! }
              : t,
          ),
        );
      }
    },
    [notebookId],
  );

  const handleToolRealtimeDeleted = useCallback(
    (event: { notebookId?: string; jobId?: string }) => {
      if (event?.notebookId !== notebookId || !event.jobId) return;
      handleToolJobDeleted(event.jobId);
    },
    [notebookId, handleToolJobDeleted],
  );

  useRealtimeEvent("tool.updated", handleToolRealtimeUpdated);
  useRealtimeEvent("tool.deleted", handleToolRealtimeDeleted);

  const requestedOpen = searchParams.get("open");
  const requestedItem = searchParams.get("item");
  const requestedTitle = searchParams.get("title");
  const requestedType = searchParams.get("type");

  useEffect(() => {
    if (!requestedOpen || !requestedItem) return;
    const label = requestedTitle?.trim() || undefined;

    if (requestedOpen === "source") {
      const existing = sourcesRef.current?.find((source) => source.id === requestedItem);
      const source: Source = existing ?? {
        id: requestedItem,
        notebookId,
        title: label || "Source",
        link: "",
        type: "Text",
        status: "READY",
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      openTabRef.current({
        kind: "source",
        refId: requestedItem,
        title: existing?.title || label || source.title || "Source",
        source,
      });
    } else if (requestedOpen === "conversation") {
      openTabRef.current({
        kind: "chat",
        refId: requestedItem,
        title: label || "Conversation",
      });
    } else if (requestedOpen === "tool") {
      const toolType = isJobType(requestedType) ? requestedType : "STUDY_GUIDE";
      openTabRef.current({
        kind: "tool",
        refId: requestedItem,
        title: label || TOOL_META[toolType].title,
        toolType,
      });
    } else {
      return;
    }

    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("open");
        next.delete("item");
        next.delete("title");
        next.delete("type");
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  }, [notebookId, requestedOpen, requestedItem, requestedTitle, requestedType, setSearchParams]);

  useEffect(() => {
    if (notebook?.title) {
      setNewTitle(notebook.title);
    }
  }, [notebook]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!activeResizer) return;

      if (activeResizer === "split") {
        if (!contentRef.current) return;
        const rect = contentRef.current.getBoundingClientRect();
        const pct = ((e.clientX - rect.left) / rect.width) * 100;
        setSplitRatio(Math.min(MAX_SPLIT_PERCENT, Math.max(MIN_SPLIT_PERCENT, pct)));
        return;
      }

      if (!sectionRef.current) return;

      const rect = sectionRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;

      if (activeResizer === "left") {
        const maxAllowedPx = getMaxSidePanelPx(rect.width);
        const collapseThresholdPx = (COLLAPSED_SIDE_PANEL_PX + MIN_SIDE_PANEL_PX) / 2;
        if (x < collapseThresholdPx) {
          setLeftPanelWidth(leftDragStartWidthRef.current);
          setIsLeftCollapsed(true);
        } else {
          const clampedPx = Math.round(Math.min(Math.max(x, MIN_SIDE_PANEL_PX), maxAllowedPx));
          setLeftPanelWidth(clampedPx);
          setIsLeftCollapsed(false);
        }
      }
    };

    const handleMouseUp = () => {
      setActiveResizer(null);
    };

    if (activeResizer) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
    }

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, [activeResizer, setIsLeftCollapsed]);

  const handleMouseDownLeft = (e: React.MouseEvent) => {
    e.preventDefault();
    leftDragStartWidthRef.current = normalizedLeftPanelWidth;
    setActiveResizer("left");
  };

  const handleMouseDownSplit = (e: React.MouseEvent) => {
    e.preventDefault();
    setActiveResizer("split");
  };

  const handleTabPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>, id: string) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    tabDragStartRef.current = { id, x: e.clientX, y: e.clientY };
  }, []);

  const endTabDrag = useCallback((place: boolean) => {
    const current = tabDragRef.current;
    if (current && place && current.side) placeTabRef.current(current.id, current.side);
    tabDragStartRef.current = null;
    if (tabDragRef.current) {
      tabDragRef.current = null;
      setTabDrag(null);
    }
  }, []);

  useEffect(() => {
    const getDropSide = (x: number, y: number): "left" | "right" | null => {
      const rect = centerRef.current?.getBoundingClientRect();
      if (!rect) return null;
      const inside = x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
      if (!inside) return null;
      return x - rect.left < rect.width / 2 ? "left" : "right";
    };

    const handlePointerMove = (e: PointerEvent) => {
      const start = tabDragStartRef.current;
      if (start && !tabDragRef.current) {
        const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y);
        if (moved >= TAB_DRAG_THRESHOLD_PX) {
          dragPointerRef.current = { x: e.clientX, y: e.clientY };
          const side = getDropSide(e.clientX, e.clientY);
          tabDragRef.current = { id: start.id, side };
          setTabDrag(tabDragRef.current);
        }
        return;
      }
      const current = tabDragRef.current;
      if (current) {
        dragPointerRef.current = { x: e.clientX, y: e.clientY };
        const ghost = dragGhostRef.current;
        if (ghost) {
          ghost.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, calc(-100% - 8px))`;
        }
        const side = getDropSide(e.clientX, e.clientY);
        if (side !== current.side) {
          tabDragRef.current = { ...current, side };
          setTabDrag(tabDragRef.current);
        }
      }
    };

    const handlePointerUp = () => endTabDrag(true);
    const handleCancel = () => endTabDrag(false);
    const handleBlur = () => endTabDrag(false);

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handleCancel);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handleCancel);
      window.removeEventListener("blur", handleBlur);
    };
  }, [endTabDrag]);

  useShortcuts(
    [
      {
        id: "next-tab",
        handler: () => cycleTabRef.current(1),
        stopPropagation: true,
      },
      {
        id: "previous-tab",
        handler: previousTab,
        stopPropagation: true,
      },
    ],
    { global: true, capture: true, skipIfDefaultPrevented: false },
  );

  useShortcuts(
    [
      {
        id: "close-tab",
        handler: () => closeTabRef.current(effectiveActiveKeyRef.current),
        stopPropagation: true,
      },
      {
        id: "toggle-sidebar",
        handler: () => setIsLeftCollapsed(!isLeftCollapsedRef.current),
        stopPropagation: true,
      },
      {
        id: "chat-new",
        handler: () => openNewChatTab(),
        stopPropagation: true,
      },
      {
        id: "reopen-closed-tab",
        handler: () => reopenClosedTabRef.current(0),
        enabled: !isMacDesktop,
        stopPropagation: true,
      },
      {
        id: "cancel-tab-drag",
        handler: () => endTabDrag(false),
        enabled: Boolean(tabDrag),
        stopPropagation: true,
      },
    ],
    { global: true },
  );

  const handlePaneMouseDown = (side: "left" | "right") => (e: React.MouseEvent) => {
    if (e.button !== 0 || !effectiveSplitState) return;
    const key = side === "left" ? effectiveSplitState.leftKey : effectiveSplitState.rightKey;
    if (key && key !== activeTabKey) {
      setActiveTabKey(key);
    }
  };

  const draggingTab = tabDrag ? (tabs.find((t) => tabKey(t) === tabDrag.id) ?? null) : null;
  const dropOverlay =
    tabDrag && draggingTab ? (
      <div className="pointer-events-none absolute inset-0 z-10 flex">
        {(["left", "right"] as const).map((side) => {
          const hovered = tabDrag.side === side;
          const dimmed = tabDrag.side !== null && !hovered;
          return (
            <div
              key={side}
              className={cn("flex h-full w-1/2 p-2 transition-colors duration-200", {
                "justify-start": side === "left",
                "justify-end": side !== "left",
                "bg-gray-100/50 dark:bg-black/30": dimmed,
              })}
            >
              <div
                className={cn(
                  "flex w-full items-center justify-center rounded-xs border transition-colors duration-150",
                  {
                    "border-blue-300 bg-blue-50/80 shadow-sm dark:border-blue-700 dark:bg-blue-950/30":
                      hovered,
                    "border-transparent": !hovered,
                  },
                )}
              >
                {hovered && (
                  <div className="pointer-events-none flex items-center gap-1.5 rounded-xs border border-gray-200 bg-white px-2 py-1 text-xs font-medium text-gray-700 shadow-sm dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200">
                    <span className="shrink-0 [&>svg]:size-3.5 [&>svg]:shrink-0">
                      {getTabIcon(draggingTab)}
                    </span>
                    <span className="max-w-44 min-w-0 truncate">
                      {draggingTab.title || "Untitled"}
                    </span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    ) : null;

  const dragGhost =
    tabDrag && draggingTab ? (
      <div
        ref={dragGhostRef}
        className={cn(
          "pointer-events-none fixed top-0 left-0 z-50 flex items-center gap-1.5 rounded-xs border border-gray-200 bg-white px-2 py-1 text-xs font-medium text-gray-700 shadow-sm will-change-transform dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200",
          {
            "opacity-100": tabDrag.side,
            "opacity-60": !tabDrag.side,
          },
        )}
        style={{
          transform: `translate3d(${dragPointerRef.current.x}px, ${dragPointerRef.current.y}px, 0) translate(-50%, calc(-100% - 8px))`,
        }}
      >
        <span className="shrink-0 [&>svg]:size-3.5 [&>svg]:shrink-0">
          {getTabIcon(draggingTab)}
        </span>
        <span className="max-w-44 min-w-0 truncate">{draggingTab.title || "Untitled"}</span>
      </div>
    ) : null;

  useEffect(() => {
    if (leftPanelWidth !== normalizedLeftPanelWidth) {
      setLeftPanelWidth(normalizedLeftPanelWidth);
    }
  }, [leftPanelWidth, normalizedLeftPanelWidth, setLeftPanelWidth]);

  useEffect(() => {
    const node = sectionRef.current;
    if (!node) return;

    setContainerWidth(node.getBoundingClientRect().width);

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setContainerWidth(entry.contentRect.width);
        }
      }
    });

    observer.observe(node);
    return () => observer.disconnect();
  }, [loading, error, validNotebookId]);

  const handleDoubleClickLeft = () => {
    setIsLeftCollapsed(!isLeftCollapsed);
  };

  const {
    loading: renamingNotebook,
    error: renameError,
    clearError: clearRenameError,
    refetch: renameNotebook,
  } = useFetch<Notebook>(
    "/notebooks",
    {
      method: "PUT",
      data: {
        id: notebookId,
        title: newTitle.trim(),
      },
    },
    false,
  );

  async function handleRenameNotebook() {
    const trimmed = newTitle.trim();
    if (!trimmed) {
      setNewTitle(notebook?.title ?? "");
      return;
    }
    const result = await renameNotebook();
    if (result.ok) {
      useFetch.clearCache("/notebooks");
      useFetch.clearCache(`/notebooks/${notebookId}`);
      setNewTitle(trimmed);
      setIsRenameModalOpen(false);
      void refetchNotebook(true, false);
    } else if (!isRenameModalOpen) {
      setNewTitle(notebook?.title ?? "");
    }
  }

  const handleRenameNotebookKeyDown = useShortcut("dialog-confirm", (event) => {
    (event.currentTarget as HTMLInputElement).blur();
  });

  const chromeTabsItems = useMemo(
    () =>
      tabs.map((t) => {
        const k = tabKey(t);
        const isActive = k === effectiveActiveKey;
        const convState =
          t.kind === "chat" && t.refId !== NEW_CHAT_ID ? conversationStates[t.refId] : undefined;
        const toolStatus = t.kind === "tool" ? toolJobStates[t.refId] : undefined;
        const isGenerating =
          convState?.status === "GENERATING" ||
          toolStatus === "PENDING" ||
          toolStatus === "PROCESSING";
        const hasUnseen = Boolean(convState?.hasUnseenReply) && !isGenerating && !isActive;

        return {
          id: k,
          label: t.title || (t.kind === "chat" ? "New conversation" : t.title),
          icon: isGenerating ? (
            <Spinner
              size={14}
              className="text-blue-500 dark:text-blue-400"
              aria-label="Generating response"
            />
          ) : (
            getTabIcon(t)
          ),
          indicator: hasUnseen ? (
            <span
              className="relative flex size-2 items-center justify-center"
              aria-label="New response ready"
            >
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-blue-400 opacity-75 dark:bg-blue-500" />
              <span className="relative inline-flex size-2 rounded-full bg-blue-500 dark:bg-blue-400" />
            </span>
          ) : undefined,
          closable: true,
        };
      }),
    [tabs, effectiveActiveKey, conversationStates, toolJobStates],
  );

  const { rightGroupKeys, leftStripItems, rightStripItems, splitActive } = useMemo(() => {
    const itemsByKey = new Map(chromeTabsItems.map((item) => [item.id, item]));
    const nextRightKeys = effectiveSplitState ? effectiveSplitState.rightGroup : [];
    const nextLeftKeys = effectiveSplitState
      ? tabs.map(tabKey).filter((k) => !nextRightKeys.includes(k))
      : [];
    const nextLeftStrip = nextLeftKeys
      .map((k) => itemsByKey.get(k))
      .filter((item): item is (typeof chromeTabsItems)[number] => item !== undefined);
    const nextRightStrip = nextRightKeys
      .map((k) => itemsByKey.get(k))
      .filter((item): item is (typeof chromeTabsItems)[number] => item !== undefined);
    const splitLeftTab = effectiveSplitState
      ? (tabs.find((t) => tabKey(t) === effectiveSplitState.leftKey) ?? null)
      : null;
    const splitRightTab = effectiveSplitState
      ? (tabs.find((t) => tabKey(t) === effectiveSplitState.rightKey) ?? null)
      : null;
    return {
      rightGroupKeys: nextRightKeys,
      leftStripItems: nextLeftStrip,
      rightStripItems: nextRightStrip,
      splitActive: effectiveSplitState !== null && splitLeftTab !== null && splitRightTab !== null,
    };
  }, [chromeTabsItems, effectiveSplitState, tabs]);

  const renderTabContextMenu = useCallback(
    (id: string) => (
      <>
        <ContextMenuItem
          icon={<SplitIcon className="size-3.5" />}
          label="Split left"
          onClick={() => placeTabRef.current(id, "left")}
        />
        <ContextMenuItem
          icon={<SplitIcon className="size-3.5" />}
          label="Split right"
          onClick={() => placeTabRef.current(id, "right")}
        />
        {splitActive && (
          <ContextMenuItem
            icon={<CloseIcon className="size-3.5" />}
            label="Close split view"
            onClick={() => setSplitState(null)}
          />
        )}
      </>
    ),
    [splitActive],
  );

  const recentlyClosedMenu = (
    <Menu>
      <MenuTrigger>
        <IconButton
          icon={<ChevronIcon direction="down" className="size-4" />}
          variant="ghost"
          size="sm"
          ariaLabel="Recently closed tabs"
        />
      </MenuTrigger>
      <MenuContent align="right" className="min-w-52">
        <MenuLabel>Recently closed</MenuLabel>
        {recentlyClosed.length === 0 ? (
          <p className="px-3 py-2 text-xs text-gray-500 dark:text-gray-400">
            No recently closed tabs
          </p>
        ) : (
          recentlyClosed.map((tab, index) => (
            <MenuItem
              key={`${tabKey(tab)}-${index}`}
              icon={getTabIcon(tab)}
              label={tab.title || (tab.kind === "chat" ? "New conversation" : "Untitled")}
              onClick={() => reopenClosedTab(index)}
            />
          ))
        )}
      </MenuContent>
    </Menu>
  );

  if (!validNotebookId) {
    return (
      <div className="flex h-screen max-h-full w-full flex-col">
        <TopBar
          title={
            <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
              <span className="hidden shrink-0 text-xs font-medium tracking-wide text-gray-500 uppercase md:block dark:text-gray-400">
                Notebook /{" "}
              </span>
              <span className="text-gray-400">We couldn't load your notebook</span>
            </div>
          }
        />
        <div className="relative flex-1 overflow-hidden">
          <DitherHalftoneBackground />
          <div className="relative z-10 h-full">
            <NotebookErrorState error={{ status: 404, message: "Invalid notebook link" }} />
          </div>
        </div>
      </div>
    );
  }

  if (error && !notebook) {
    return (
      <div className="flex h-screen max-h-full w-full flex-col">
        <TopBar
          title={
            <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
              <span className="hidden shrink-0 text-xs font-medium tracking-wide text-gray-500 uppercase md:block dark:text-gray-400">
                Notebook /{" "}
              </span>
              <span className="text-gray-400">We couldn't load your notebook</span>
            </div>
          }
        />
        <div className="relative flex-1 overflow-hidden">
          <DitherHalftoneBackground />
          <div className="relative z-10 h-full">
            <NotebookErrorState error={error} onRetry={() => void refetchNotebook(true, true)} />
          </div>
        </div>
      </div>
    );
  }

  if (loading || !notebook) {
    return (
      <div className="flex h-screen max-h-full w-full flex-col">
        <TopBar
          title={
            <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
              <span className="hidden shrink-0 text-xs font-medium tracking-wide text-gray-500 uppercase md:block dark:text-gray-400">
                Notebook /{" "}
              </span>
              <span className="opacity-0">Loading</span>
            </div>
          }
        />
        <div className="relative flex flex-1 items-center justify-center overflow-hidden">
          <DitherHalftoneBackground />
          <Spinner className="relative z-10" />
        </div>
      </div>
    );
  }

  const tabActiveIndicatorFor = (isPaneActive: boolean) =>
    isPaneActive ? undefined : cn("bg-gray-300 dark:bg-gray-700");

  const effectiveSplitRatio = splitRatio ?? 50;
  const renderedLeftWidthPx = isLeftCollapsed
    ? COLLAPSED_SIDE_PANEL_PX
    : Math.min(normalizedLeftPanelWidth, getMaxSidePanelPx(containerWidth));

  const centerColumn = (
    <div ref={centerRef} className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <div className="relative flex h-12 shrink-0 overflow-hidden bg-gray-50/60 dark:bg-gray-900/40">
        <div
          className="relative z-1 min-w-0 shrink-0 overflow-hidden"
          style={{ width: splitActive ? `${effectiveSplitRatio}%` : "100%" }}
        >
          <ChromeTabs
            tabs={splitActive ? leftStripItems : chromeTabsItems}
            activeTabId={
              splitActive && effectiveSplitState ? effectiveSplitState.leftKey : effectiveActiveKey
            }
            onSelect={selectTab}
            onClose={closeTab}
            onTabPointerDown={handleTabPointerDown}
            renderTabContextMenu={renderTabContextMenu}
            actions={splitActive ? undefined : recentlyClosedMenu}
            className="h-12 bg-transparent dark:bg-transparent"
            activeIndicatorClassName={
              splitActive
                ? tabActiveIndicatorFor(!rightGroupKeys.includes(effectiveActiveKey))
                : undefined
            }
          />
        </div>
        {splitActive && effectiveSplitState && (
          <>
            <div className="relative z-1 w-px shrink-0 bg-gray-200 dark:bg-gray-800" />
            <div className="relative z-1 min-w-0 flex-1 overflow-hidden">
              <ChromeTabs
                tabs={rightStripItems}
                activeTabId={effectiveSplitState.rightKey}
                onSelect={selectTab}
                onClose={closeTab}
                onTabPointerDown={handleTabPointerDown}
                renderTabContextMenu={renderTabContextMenu}
                actions={recentlyClosedMenu}
                className="h-12 bg-transparent dark:bg-transparent"
                activeIndicatorClassName={tabActiveIndicatorFor(
                  rightGroupKeys.includes(effectiveActiveKey),
                )}
              />
            </div>
          </>
        )}
      </div>

      <div
        ref={contentRef}
        className="relative min-h-0 flex-1 overflow-hidden bg-white dark:bg-gray-950"
      >
        {tabs.map((t) => {
          const k = tabKey(t);
          const isActive = k === effectiveActiveKey;
          const paneRole: "full" | "left" | "right" | "hidden" =
            splitActive && effectiveSplitState
              ? k === effectiveSplitState.leftKey
                ? "left"
                : k === effectiveSplitState.rightKey
                  ? "right"
                  : "hidden"
              : isActive
                ? "full"
                : "hidden";
          const isVisible = paneRole !== "hidden";

          if (isVisible) {
            mountedTabKeysRef.current.add(k);
          }

          if (!mountedTabKeysRef.current.has(k)) {
            return null;
          }

          const paneStyle: React.CSSProperties | undefined =
            paneRole === "left"
              ? { left: 0, width: `${effectiveSplitRatio}%` }
              : paneRole === "right"
                ? { left: `calc(${effectiveSplitRatio}% + 1px)`, right: 0 }
                : undefined;

          return (
            <div
              key={k}
              style={paneStyle}
              onMouseDown={
                paneRole === "left"
                  ? handlePaneMouseDown("left")
                  : paneRole === "right"
                    ? handlePaneMouseDown("right")
                    : undefined
              }
              className={cn("absolute inset-y-0 h-full overflow-hidden", {
                "inset-x-0": paneRole === "full" || paneRole === "hidden",
                "tab-pane-inactive": !isVisible,
              })}
            >
              <TabPaneContent
                tab={t}
                tabKeyStr={k}
                notebookId={notebookId}
                isActive={isActive}
                isVisible={isVisible}
                sources={notebook?.sources ?? EMPTY_SOURCES}
                selectedSourceIds={selectedSourceIds}
                isOverviewGenerating={isOverviewGenerating}
                onSourceSelectFromChat={handleSourceSelectFromChat}
                onConversationCreated={handleConversationCreated}
                onTabTitleChange={handleTabTitleChange}
                onConversationCompleted={handleConversationCompleted}
                onConversationSeen={handleConversationSeen}
                onConversationStateChange={handleConversationStateChange}
                onToolJobStatusChange={handleToolJobStatusChange}
                onCloseTab={closeTab}
                onSourceDeleted={handleSourceDeleted}
                onNoteUpdated={handleNoteUpdated}
                onNoteDeleted={handleNoteDeleted}
                onNoteCreated={handleNoteCreated}
                onOpenToolJob={handleOpenToolJob}
              />
            </div>
          );
        })}

        {splitActive && (
          <div
            style={{ left: `${effectiveSplitRatio}%` }}
            className="group absolute inset-y-0 z-5 flex -translate-x-1/2 cursor-col-resize items-stretch justify-center after:absolute after:-inset-x-3 after:inset-y-0"
            onMouseDown={handleMouseDownSplit}
            title="Drag to resize"
          >
            <div
              className={cn("w-px rounded-xs transition-all duration-150", {
                "bg-blue-500 dark:bg-blue-400": activeResizer === "split",
                "bg-gray-200 group-hover:bg-blue-400/70 dark:bg-gray-800 dark:group-hover:bg-blue-500/70":
                  activeResizer !== "split",
              })}
            />
          </div>
        )}
      </div>
      {dropOverlay}
      {dragGhost}
    </div>
  );

  return (
    <div className="flex h-screen max-h-full w-full flex-col">
      <title>{notebook?.title ? `${notebook.title} - Notebook - Escruta` : "Escruta"}</title>
      <TopBar
        title={
          <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
            <span className="hidden shrink-0 text-xs font-medium tracking-wide text-gray-500 uppercase md:block dark:text-gray-400">
              Notebook /{" "}
            </span>
            <input
              className={cn(
                "w-full truncate border-none bg-transparent p-0 text-lg font-semibold transition-colors duration-200 app-region-no-drag focus:ring-0 focus:outline-none",
                {
                  "text-blue-600 dark:text-blue-400": renamingNotebook,
                },
              )}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onBlur={() => {
                const trimmed = newTitle.trim();
                if (!trimmed) {
                  setNewTitle(notebook?.title ?? "");
                  return;
                }
                if (trimmed !== notebook?.title) {
                  void handleRenameNotebook();
                }
              }}
              onKeyDown={handleRenameNotebookKeyDown}
              disabled={renamingNotebook}
              placeholder="Give your notebook a title..."
            />
          </div>
        }
      />

      <div className="relative flex-1 overflow-hidden">
        <section ref={sectionRef} className="flex h-full overflow-hidden">
          <div
            className={cn(
              "flex min-h-0 shrink-0 flex-col overflow-hidden bg-gray-50/60 dark:bg-gray-900/50",
              activeResizer !== "left" &&
                "transition-[width,min-width,max-width,background-color,border-color] duration-200 ease-out",
            )}
            style={{
              width: `${renderedLeftWidthPx}px`,
              minWidth: `${renderedLeftWidthPx}px`,
              maxWidth: `${renderedLeftWidthPx}px`,
            }}
          >
            <div className="h-full w-full">
              <NotebookSidebar
                notebookId={notebookId}
                sources={notebook?.sources ?? EMPTY_SOURCES}
                isLoading={loading}
                selectedSourceIds={selectedSourceIds}
                currentConversationId={currentConversationId}
                activeToolJobId={activeToolJobId}
                conversationsRefreshKey={conversationsRefreshKey}
                seenConversationId={seenConversationId}
                notesRefreshKey={notesRefreshKey}
                collapsed={isLeftCollapsed}
                defaultActiveTab={defaultSidebarTab}
                onCollapsedChange={setIsLeftCollapsed}
                onNewChat={openNewChatTab}
                onOpenSource={handleOpenSourceFromSidebar}
                onOpenNote={handleOpenNoteFromSidebar}
                onSelectConversation={handleSelectConversationFromSidebar}
                onToggleSource={handleToggleSource}
                onSelectAllSources={handleSelectAllSources}
                onClearSourceSelection={handleClearSourceSelection}
                onSourcesChange={handleRefreshSources}
                onReviewWithTutor={handleReviewWithTutor}
                onOpenToolJob={handleOpenToolJob}
                onOverviewGeneratingChange={setIsOverviewGenerating}
                onConversationRenamed={handleConversationRenamed}
                onConversationDeleted={handleConversationDeletedFromList}
                onNoteRenamed={handleNoteRenamedFromList}
                onNoteDeleted={handleNoteDeletedFromList}
                onToolJobRenamed={handleToolJobRenamed}
                onToolJobDeleted={handleToolJobDeleted}
              />
            </div>
          </div>

          <div
            className="group relative z-5 flex shrink-0 cursor-col-resize items-stretch justify-center after:absolute after:-inset-3"
            onMouseDown={handleMouseDownLeft}
            onDoubleClick={handleDoubleClickLeft}
            title="Double click to collapse or expand"
          >
            <div
              className={cn("w-px rounded-xs transition-all duration-150", {
                "bg-blue-500 dark:bg-blue-400": activeResizer === "left",
                "bg-gray-200 group-hover:bg-blue-400/70 dark:bg-gray-800 dark:group-hover:bg-blue-500/70":
                  activeResizer !== "left",
              })}
            />
          </div>

          {centerColumn}
        </section>
      </div>

      {activeResizer && <div className="fixed inset-0 z-50 cursor-col-resize select-none" />}
      {tabDrag && <div className="fixed inset-0 z-40 cursor-grabbing select-none" />}

      <RenameNotebookModal
        isOpen={isRenameModalOpen}
        onClose={() => {
          setIsRenameModalOpen(false);
          setNewTitle(notebook?.title ?? "");
          clearRenameError();
        }}
        newTitle={newTitle}
        setNewTitle={setNewTitle}
        handleRenameNotebook={handleRenameNotebook}
        renamingNotebook={renamingNotebook}
        renameError={renameError}
      />
    </div>
  );
}
