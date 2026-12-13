import { AnimatePresence } from "motion/react";
import { useMemo, useCallback, useState, useEffect, useRef } from "react";

import { ChatNewIcon, ChatIcon, RestartIcon, SearchIcon } from "@/components/icons";
import { getSortedItems, type SortOption } from "@/components/settings/lib/sort";
import {
  Alert,
  Button,
  Skeleton,
  IconButton,
  TextField,
  Spinner,
  Tooltip,
  SidePanel,
  PanelList,
  PanelListItem,
  SortMenu,
} from "@/components/ui";
import { useStoredValue, useFetch, useRealtimeEvent, useRealtimeReconnect } from "@/hooks";
import type { UseFetchOptions } from "@/hooks/useFetch";
import type { ChatMode, Conversation, ConversationStatus, ConversationsPage } from "@/interfaces";
import { cn } from "@/lib/utils";

import { ConversationChip } from "./ConversationChip";

interface ConversationHistoryProps {
  notebookId: string;
  currentConversationId?: string | null;
  refreshTrigger?: number;
  seenConversationId?: string | null;
  onSelectConversation: (conversationId: string, title: string) => void;
  onConversationRenamed?: (conversation: Conversation) => void;
  onConversationDeleted?: (conversation: Conversation) => void;
  onNewConversation: () => void;
}

const CONVERSATIONS_PER_PAGE = 10;

export function ConversationHistory({
  notebookId,
  currentConversationId,
  refreshTrigger,
  seenConversationId,
  onSelectConversation,
  onConversationRenamed,
  onConversationDeleted,
  onNewConversation,
}: ConversationHistoryProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const { value: sortPreference, setValue: setSortPreference } = useStoredValue<SortOption>(
    "conversationsSortPreference",
    "Newest",
  );
  const sortBy = sortPreference ?? "Newest";
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [offset, setOffset] = useState<number>(0);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [total, setTotal] = useState<number>(0);
  const [isSortChanging, setIsSortChanging] = useState<boolean>(false);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const conversationsRef = useRef<Conversation[]>([]);
  conversationsRef.current = conversations;
  const prevSearchRef = useRef(debouncedSearch);
  const prevRefreshTriggerRef = useRef(refreshTrigger);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    if (prevSearchRef.current === debouncedSearch) return;
    prevSearchRef.current = debouncedSearch;
    setOffset(0);
    setConversations([]);
  }, [debouncedSearch]);

  useEffect(() => {
    if (refreshTrigger === undefined || refreshTrigger === prevRefreshTriggerRef.current) {
      return;
    }
    prevRefreshTriggerRef.current = refreshTrigger;
    if (refreshTrigger === 0) return;
    setOffset(0);
    refetchRef.current(false);
  }, [refreshTrigger]);

  useEffect(() => {
    if (!seenConversationId) return;
    setConversations((prev) =>
      prev.map((c) =>
        c.id === seenConversationId && c.hasUnseenReply ? { ...c, hasUnseenReply: false } : c,
      ),
    );
  }, [seenConversationId]);

  useEffect(() => {
    if (!currentConversationId) return;
    setConversations((prev) =>
      prev.map((c) =>
        c.id === currentConversationId && c.hasUnseenReply ? { ...c, hasUnseenReply: false } : c,
      ),
    );
  }, [currentConversationId]);

  const handleConversationUpdated = useCallback(
    (event: {
      notebookId?: string;
      conversationId?: string;
      title?: string;
      mode?: ChatMode;
      status?: ConversationStatus;
      hasUnseenReply?: boolean;
      createdAt?: string;
      updatedAt?: string;
    }) => {
      if (event?.notebookId !== notebookId || !event.conversationId) return;

      const isCurrentlyActive = event.conversationId === currentConversationId;
      const hasUnseenReply = isCurrentlyActive ? false : Boolean(event.hasUnseenReply);

      setConversations((prev) => {
        const index = prev.findIndex((c) => c.id === event.conversationId);
        if (index >= 0) {
          const existing = prev[index];
          const updated: Conversation = {
            ...existing,
            title: event.title ?? existing.title,
            mode: event.mode ?? existing.mode,
            status: event.status ?? existing.status,
            hasUnseenReply,
            updatedAt: event.updatedAt ?? new Date().toISOString(),
          };
          const remaining = prev.filter((c) => c.id !== event.conversationId);
          return [updated, ...remaining];
        }

        if (debouncedSearch) {
          const title = event.title ?? "";
          if (!title.toLowerCase().includes(debouncedSearch.toLowerCase())) {
            return prev;
          }
        }

        const created: Conversation = {
          id: event.conversationId!,
          title: event.title ?? "New conversation",
          mode: event.mode ?? "NORMAL",
          status: event.status ?? "IDLE",
          hasUnseenReply,
          createdAt: event.createdAt ?? new Date().toISOString(),
          updatedAt: event.updatedAt ?? new Date().toISOString(),
        };
        setTotal((t) => t + 1);
        return [created, ...prev];
      });
    },
    [notebookId, currentConversationId, debouncedSearch],
  );

  useRealtimeEvent("conversation.updated", handleConversationUpdated);

  const fetchOptions = useMemo<UseFetchOptions<ConversationsPage>>(
    () => ({
      method: "GET" as const,
      skipCache: true,
      params: {
        limit: CONVERSATIONS_PER_PAGE.toString(),
        offset: offset.toString(),
        sort: sortBy,
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
      },
      onSuccess: (data: ConversationsPage) => {
        if (offset === 0) {
          setConversations(data.conversations);
        } else {
          setConversations((prev) => {
            const seen = new Set(prev.map((c) => c.id));
            const uniqueNew = data.conversations.filter((c) => !seen.has(c.id));
            return [...prev, ...uniqueNew];
          });
        }
        setHasMore(data.hasMore);
        setTotal(data.total);
        setIsSortChanging(false);
      },
      onError: () => {
        setIsSortChanging(false);
      },
    }),
    [debouncedSearch, offset, sortBy],
  );

  const { loading, error, refetch } = useFetch<ConversationsPage>(
    `notebooks/${notebookId}/conversations`,
    fetchOptions,
  );

  const refetchRef = useRef<(showLoading?: boolean) => void>(() => {});
  refetchRef.current = (showLoading = true) => {
    void refetch(true, showLoading);
  };

  useRealtimeReconnect(() => {
    if (conversationsRef.current.some((c) => c.status === "GENERATING")) {
      void refetch(true, false);
    }
  });

  const loadMore = useCallback(() => {
    if (!loading && hasMore) {
      setOffset((prev) => prev + CONVERSATIONS_PER_PAGE);
    }
  }, [loading, hasMore]);

  const loadMoreCallbackRef = useRef(loadMore);
  loadMoreCallbackRef.current = loadMore;

  const setLoadMoreRef = useCallback((node: HTMLDivElement | null) => {
    loadMoreRef.current = node;

    if (!node) return;

    let element = node.parentElement;
    while (element) {
      const style = window.getComputedStyle(element);
      if (style.overflowY === "auto" || style.overflowY === "scroll") {
        scrollContainerRef.current = element;
        break;
      }
      element = element.parentElement;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          loadMoreCallbackRef.current();
        }
      },
      {
        threshold: 0.1,
        rootMargin: "0px 0px 100px 0px",
        root: scrollContainerRef.current,
      },
    );

    observer.observe(node);

    return () => {
      observer.disconnect();
    };
  }, []);

  const handleSelectConversation = useCallback(
    (conversation: Conversation) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversation.id && c.hasUnseenReply ? { ...c, hasUnseenReply: false } : c,
        ),
      );
      onSelectConversation(conversation.id, conversation.title);
    },
    [onSelectConversation],
  );

  const handleRenameConversation = useCallback(
    (conversation: Conversation) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversation.id
            ? { ...c, ...conversation, updatedAt: conversation.updatedAt ?? c.updatedAt }
            : c,
        ),
      );
      onConversationRenamed?.(conversation);
    },
    [onConversationRenamed],
  );

  const handleDeleteConversation = useCallback(
    (conversation: Conversation) => {
      setConversations((prev) => prev.filter((c) => c.id !== conversation.id));
      setTotal((prev) => Math.max(0, prev - 1));
      onConversationDeleted?.(conversation);
    },
    [onConversationDeleted],
  );

  const handleSortChange = useCallback(
    (nextSort: SortOption) => {
      if (nextSort === sortBy) return;
      setIsSortChanging(true);
      setSortPreference(nextSort);
      setOffset(0);
      setConversations([]);
    },
    [setSortPreference, sortBy],
  );

  const sortedConversations = useMemo(
    () => getSortedItems(conversations, sortBy, (conversation) => conversation.updatedAt),
    [conversations, sortBy],
  );

  const isInitialLoading = loading && conversations.length === 0;
  const isLoadingMore = loading && conversations.length > 0;
  const isSearchPending = searchQuery !== debouncedSearch;
  const isSearchLoading =
    (isSearchPending || (loading && offset === 0)) &&
    Boolean(searchQuery.trim() || debouncedSearch.trim());
  const showSkeleton = isInitialLoading || isSearchLoading || isSortChanging;

  return (
    <SidePanel
      title="Conversations"
      actions={
        <>
          <SortMenu value={sortBy} onChange={handleSortChange} label="conversations" />
          <Tooltip text="New conversation" position="bottom">
            <IconButton
              icon={<ChatNewIcon className="size-3.5" />}
              variant="primary"
              size="sm"
              onClick={onNewConversation}
              ariaLabel="New conversation"
            />
          </Tooltip>
        </>
      }
      toolbar={
        <TextField
          id="search-conversations"
          search
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={
            !showSkeleton && total === 0 ? "No conversations yet" : "Search your conversations..."
          }
          onClear={() => setSearchQuery("")}
        />
      }
      contentClassName="space-y-2 px-4 py-3"
    >
      {showSkeleton ? (
        <>
          <Skeleton variant="rectangle" height={48} />
          <Skeleton variant="rectangle" height={48} />
          <Skeleton variant="rectangle" height={48} />
        </>
      ) : error && conversations.length === 0 ? (
        <div className="flex flex-col items-start gap-3 py-2">
          <Alert
            variant="danger"
            message={error.message || "We couldn't load your conversations."}
          />
          <Button
            variant="ghost"
            size="sm"
            icon={<RestartIcon className="size-4" />}
            onClick={() => void refetch(true, true)}
          >
            Try again
          </Button>
        </div>
      ) : conversations.length === 0 ? (
        debouncedSearch ? (
          <div className="flex size-full flex-col items-center justify-start pt-12 text-center">
            <div className="mb-5 flex size-20 items-center justify-center rounded-xs border border-blue-300 bg-blue-50 shadow-sm dark:border-blue-700 dark:bg-blue-950/30">
              <div className="size-10 text-blue-500 dark:text-blue-400">
                <SearchIcon />
              </div>
            </div>
            <h3 className="mb-2 text-lg font-semibold text-gray-900 dark:text-gray-100">
              No results
            </h3>
            <p className="max-w-xs text-sm leading-relaxed text-gray-500 dark:text-gray-400">
              No conversations match that, try another search.
            </p>
          </div>
        ) : (
          <div className="flex size-full flex-col items-center justify-start pt-12 text-center">
            <div className="mb-5 flex size-20 items-center justify-center rounded-xs border border-blue-300 bg-blue-50 shadow-sm dark:border-blue-700 dark:bg-blue-950/30">
              <div className="size-10 text-blue-500 dark:text-blue-400">
                <ChatIcon />
              </div>
            </div>
            <h3 className="mb-2 text-lg font-semibold text-gray-900 dark:text-gray-100">
              No conversations yet
            </h3>
            <p className="max-w-xs text-sm leading-relaxed text-gray-500 dark:text-gray-400">
              Start a new conversation to chat with your documents.
            </p>
          </div>
        )
      ) : (
        <>
          <PanelList className="flex flex-col gap-2">
            <AnimatePresence>
              {sortedConversations.map((conversation) => (
                <PanelListItem key={conversation.id}>
                  <ConversationChip
                    conversation={conversation}
                    notebookId={notebookId}
                    isActive={conversation.id === currentConversationId}
                    onSelect={handleSelectConversation}
                    onRename={handleRenameConversation}
                    onDelete={handleDeleteConversation}
                  />
                </PanelListItem>
              ))}
            </AnimatePresence>
          </PanelList>
          <div ref={setLoadMoreRef} className={cn("h-4", { hidden: !hasMore })} />
          {isLoadingMore && (
            <div className="flex justify-center py-2">
              <Spinner />
            </div>
          )}
        </>
      )}
    </SidePanel>
  );
}
