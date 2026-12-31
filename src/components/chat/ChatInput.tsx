import { forwardRef, useCallback, useImperativeHandle, useState } from "react";

import { SendIcon } from "@/components/icons";
import { IconButton, TextField, Tooltip } from "@/components/ui";
import { useShortcut } from "@/hooks";
import { cn } from "@/lib/utils";

export interface ChatInputHandle {
  setInput: (value: string) => void;
}

interface ChatInputProps {
  initialValue?: string;
  placeholder: string;
  disabled: boolean;
  autoFocus?: boolean;
  isChatLoading: boolean;
  onSend: (text: string) => boolean;
  onStop: () => void;
}

export const ChatInput = forwardRef<ChatInputHandle, ChatInputProps>(function ChatInput(
  { initialValue = "", placeholder, disabled, autoFocus = false, isChatLoading, onSend, onStop },
  ref,
) {
  const [input, setInput] = useState(initialValue);

  useImperativeHandle(
    ref,
    () => ({
      setInput: (value) => setInput(value),
    }),
    [],
  );

  const handleSend = useCallback(() => {
    if (disabled || !input.trim()) return;
    if (onSend(input)) setInput("");
  }, [disabled, input, onSend]);

  const handleInputKeyDown = useShortcut(
    "chat-send",
    () => {
      handleSend();
    },
    { enabled: !disabled && input.trim().length > 0 },
  );

  return (
    <>
      <div
        className={cn(
          "flex min-h-11 min-w-0 flex-1 items-end gap-2 rounded-xs border border-gray-300 bg-white px-3.5 py-1.5 shadow-xs transition-[border-color,box-shadow,background-color] duration-150 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 dark:border-gray-700 dark:bg-gray-900 dark:focus-within:border-blue-400 dark:focus-within:ring-blue-400/20",
          !disabled &&
            "[&:hover:not(:focus-within)]:border-gray-400 dark:[&:hover:not(:focus-within)]:border-gray-600",
        )}
      >
        <TextField
          id="chat-input"
          value={input}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setInput(e.target.value)}
          onKeyDown={handleInputKeyDown}
          placeholder={placeholder}
          className="my-0.75 min-h-0! min-w-0 flex-1 rounded-xs border-0 bg-white p-0 text-base leading-6 shadow-none transition-none focus:border-transparent focus:ring-0 disabled:bg-white disabled:opacity-100 dark:bg-gray-900 dark:focus:ring-0 dark:disabled:bg-gray-900"
          disabled={disabled}
          autoFocus={autoFocus}
          minRows={1}
          maxRows={8}
          multiline
        />
      </div>
      {isChatLoading ? (
        <Tooltip text="Stop generating" position="top" className="flex shrink-0">
          <IconButton
            icon={
              <svg viewBox="0 0 24 24" fill="currentColor" className="size-4.5">
                <rect x="6" y="6" width="12" height="12" rx="1.5" />
              </svg>
            }
            onClick={onStop}
            ariaLabel="Stop generating"
            size="md"
            className="size-11"
            variant="secondary"
          />
        </Tooltip>
      ) : (
        <Tooltip text="Send your question" position="top" className="flex shrink-0">
          <IconButton
            icon={<SendIcon className="size-4.5" />}
            onClick={handleSend}
            disabled={disabled || !input.trim()}
            ariaLabel="Send your question"
            size="md"
            className="size-11 disabled:border-blue-300 disabled:bg-blue-300 disabled:text-white disabled:opacity-100 dark:disabled:border-blue-800 dark:disabled:bg-blue-900 dark:disabled:text-blue-400"
            variant="primary"
          />
        </Tooltip>
      )}
    </>
  );
});
