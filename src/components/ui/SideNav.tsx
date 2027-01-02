import { motion } from "motion/react";
import { memo, useState, useImperativeHandle, forwardRef } from "react";

import { ChatNewIcon, CollapseHorizontalIcon, ExpandHorizontalIcon } from "@/components/icons";
import { useAccessibility } from "@/hooks";
import { panelSwitchTransition } from "@/lib/motion";
import { cn } from "@/lib/utils";

import { IconButton } from "./IconButton";
import { Tooltip } from "./Tooltip";

export type SideNavItem = {
  id: string;
  label: string;
  icon?: React.ReactNode;
  content: React.ReactNode;
  badge?: number | undefined;
  eagerMount?: boolean;
};

type SideNavProps = {
  items: SideNavItem[];
  defaultActiveTab?: string;
  onChange?: (tabId: string) => void;
  className?: string;
  onToggleCollapse?: () => void;
  onNewChat?: () => void;
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
};

export interface SideNavRef {
  setActiveTab: (tabId: string) => void;
}

export const SideNav = memo(
  forwardRef<SideNavRef, SideNavProps>(
    (
      {
        items,
        defaultActiveTab,
        onChange,
        className = "",
        onToggleCollapse,
        onNewChat,
        collapsed = false,
        onCollapsedChange,
      },
      ref,
    ) => {
      const { effectiveReducedMotion } = useAccessibility();
      const [activeTabId, setActiveTabId] = useState<string>(
        defaultActiveTab || (items.length > 0 ? items[0].id : ""),
      );
      const [mountedTabIds, setMountedTabIds] = useState<Set<string>>(() => {
        const initial = new Set<string>();
        const startId = defaultActiveTab || (items.length > 0 ? items[0].id : "");
        if (startId) initial.add(startId);
        for (const item of items) {
          if (item.eagerMount) initial.add(item.id);
        }
        return initial;
      });

      const markMounted = (tabId: string) => {
        setMountedTabIds((prev) => {
          if (prev.has(tabId)) return prev;
          const next = new Set(prev);
          next.add(tabId);
          return next;
        });
      };

      useImperativeHandle(ref, () => ({
        setActiveTab: (tabId: string) => {
          markMounted(tabId);
          setActiveTabId(tabId);
          if (onChange) {
            onChange(tabId);
          }
        },
      }));

      const setPanelCollapsed = (next: boolean) => {
        if (onCollapsedChange) {
          onCollapsedChange(next);
        } else if (next !== collapsed) {
          onToggleCollapse?.();
        }
      };

      const handleTabClick = (tabId: string) => {
        if (tabId === activeTabId) {
          setPanelCollapsed(!collapsed);
          return;
        }

        markMounted(tabId);
        setActiveTabId(tabId);
        if (onChange) {
          onChange(tabId);
        }
        if (collapsed) {
          setPanelCollapsed(false);
        }
      };

      if (items.length === 0) return null;

      const activeTab = items.find((tab) => tab.id === activeTabId) ?? items[0];

      return (
        <div
          className={cn(
            "flex h-full w-full min-w-0 overflow-hidden",
            collapsed ? "flex-row" : "flex-col",
            className,
          )}
        >
          {collapsed ? (
            <div className="flex w-12 max-w-12 min-w-12 shrink-0 flex-col items-center overflow-x-hidden overflow-y-auto bg-gray-50/60 dark:bg-gray-900/40">
              {onNewChat && (
                <div className="flex h-12 w-full shrink-0 items-center justify-center border-b border-gray-200 dark:border-gray-800">
                  <Tooltip text="New conversation" position="right">
                    <IconButton
                      icon={<ChatNewIcon className="size-4" />}
                      onClick={onNewChat}
                      variant="primary"
                      size="sm"
                      ariaLabel="New conversation"
                    />
                  </Tooltip>
                </div>
              )}
              <nav
                aria-label="Panel sections"
                className="flex w-full flex-col items-center gap-1 py-2"
              >
                {items.map((tab) => {
                  const active = activeTab.id === tab.id;
                  return (
                    <Tooltip key={tab.id} text={tab.label} position="right">
                      <button
                        onClick={() => handleTabClick(tab.id)}
                        type="button"
                        aria-current={active ? "page" : undefined}
                        aria-label={tab.label}
                        className={cn(
                          "group relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-xs transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-inset dark:focus-visible:ring-blue-400",
                          active
                            ? "text-gray-900 hover:bg-gray-200/70 dark:text-gray-100 dark:hover:bg-gray-800"
                            : "text-gray-500 hover:bg-gray-200/60 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100",
                        )}
                      >
                        <span className="relative flex size-4.5 shrink-0 items-center justify-center [&>svg]:size-4.5 [&>svg]:shrink-0">
                          {tab.icon}
                          {typeof tab.badge === "number" && tab.badge > 0 && (
                            <span className="absolute -top-1.5 -right-2 flex h-4 min-w-4 items-center justify-center rounded-xs bg-blue-500 px-1 text-[10px] leading-none font-semibold text-white ring-1 ring-white dark:bg-blue-600 dark:ring-gray-950">
                              {tab.badge > 99 ? "99+" : tab.badge}
                            </span>
                          )}
                        </span>
                      </button>
                    </Tooltip>
                  );
                })}
              </nav>
              {onToggleCollapse && (
                <div className="mt-auto flex h-12 w-full shrink-0 items-center justify-center border-t border-gray-200 dark:border-gray-800">
                  <Tooltip text="Expand panel" position="right">
                    <IconButton
                      icon={<ExpandHorizontalIcon direction="right" className="size-4" />}
                      onClick={onToggleCollapse}
                      variant="ghost"
                      size="sm"
                      ariaLabel="Expand panel"
                    />
                  </Tooltip>
                </div>
              )}
            </div>
          ) : (
            <div className="flex h-12 w-full shrink-0 items-center justify-between gap-2 border-b border-gray-200 bg-gray-50/60 px-2 dark:border-gray-800 dark:bg-gray-900/40">
              <nav aria-label="Panel sections" className="flex h-full min-w-0 items-center gap-0.5">
                {items.map((tab) => {
                  const active = activeTab.id === tab.id;
                  return (
                    <Tooltip key={tab.id} text={tab.label} position="bottom" className="h-full">
                      <button
                        onClick={() => handleTabClick(tab.id)}
                        type="button"
                        aria-current={active ? "page" : undefined}
                        aria-label={tab.label}
                        className={cn(
                          "group relative flex h-full w-9 shrink-0 cursor-pointer items-center justify-center transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-inset dark:focus-visible:ring-blue-400",
                          active
                            ? "text-blue-600 dark:text-blue-400"
                            : "text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100",
                        )}
                      >
                        <span className="relative flex size-4.5 shrink-0 items-center justify-center [&>svg]:size-4.5 [&>svg]:shrink-0">
                          {tab.icon}
                          {typeof tab.badge === "number" && tab.badge > 0 && (
                            <span className="absolute -top-1.5 -right-2 flex h-4 min-w-4 items-center justify-center rounded-xs bg-blue-500 px-1 text-[10px] leading-none font-semibold text-white ring-1 ring-white dark:bg-blue-600 dark:ring-gray-950">
                              {tab.badge > 99 ? "99+" : tab.badge}
                            </span>
                          )}
                        </span>
                        {active && (
                          <motion.span
                            layoutId="sidenav-active-underline"
                            aria-hidden="true"
                            transition={
                              effectiveReducedMotion
                                ? { duration: 0 }
                                : { type: "spring", stiffness: 520, damping: 40 }
                            }
                            className="pointer-events-none absolute inset-x-1 bottom-0 h-0.5 bg-blue-500 dark:bg-blue-400"
                          />
                        )}
                      </button>
                    </Tooltip>
                  );
                })}
              </nav>

              <div className="flex shrink-0 items-center gap-1">
                {onNewChat && (
                  <Tooltip text="New conversation" position="bottom">
                    <IconButton
                      icon={<ChatNewIcon className="size-4" />}
                      onClick={onNewChat}
                      variant="primary"
                      size="sm"
                      ariaLabel="New conversation"
                    />
                  </Tooltip>
                )}
                {onToggleCollapse && (
                  <Tooltip text="Collapse panel" position="bottom">
                    <IconButton
                      icon={<CollapseHorizontalIcon className="size-4" />}
                      onClick={onToggleCollapse}
                      variant="ghost"
                      size="sm"
                      ariaLabel="Collapse panel"
                    />
                  </Tooltip>
                )}
              </div>
            </div>
          )}

          <div
            aria-hidden={collapsed}
            inert={collapsed || undefined}
            className={cn(
              "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
              collapsed && "pointer-events-none hidden",
            )}
          >
            {items.map((tab) => {
              const isTabActive = tab.id === activeTab.id;
              if (!isTabActive && !tab.eagerMount && !mountedTabIds.has(tab.id)) {
                return null;
              }

              return (
                <motion.div
                  key={tab.id}
                  initial={false}
                  animate={{ opacity: isTabActive ? 1 : 0 }}
                  transition={effectiveReducedMotion ? { duration: 0 } : panelSwitchTransition}
                  aria-hidden={!isTabActive || collapsed}
                  className={cn(
                    "flex h-full min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden",
                    !isTabActive && "hidden",
                    collapsed && "invisible",
                  )}
                >
                  {tab.content}
                </motion.div>
              );
            })}
          </div>
        </div>
      );
    },
  ),
);

SideNav.displayName = "SideNav";
