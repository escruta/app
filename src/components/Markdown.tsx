import { memo, useMemo, useRef, type ReactElement } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

import "katex/dist/katex.min.css";
import { cn } from "../lib/utils";
import { type CitedSource } from "./chat/ChatMessage";
import { CodeBlock } from "./CodeBlock";
import { Tooltip, Chip } from "./ui";

const REMARK_EMPTY: [] = [];
const REMARK_GFM = [remarkGfm];
const REMARK_MATH = [remarkMath];
const REMARK_MATH_GFM = [remarkMath, remarkGfm];
const REHYPE_EMPTY: [] = [];
const REHYPE_KATEX = [rehypeKatex];

const MAX_STATIC_COMPONENTS_CACHE = 64;
const MAX_RENDERED_MARKDOWN_CACHE = 600;

const staticComponentsCache = new Map<string, Components>();
const renderedMarkdownCache = new Map<string, ReactElement>();

const CODE_SEGMENT_PATTERN = /(```[\s\S]*?```|`[^`\n]+`)/g;
const DISPLAY_MATH_PATTERN = /(?<!\\)\$\$([\s\S]*?)(?<!\\)\$\$/g;

function preprocessMarkdownText(text: string): string {
  if (!text.includes("\\") && !text.includes("$$")) return text;
  const normalized = text
    .replace(/\\\[/g, "$$$$")
    .replace(/\\\]/g, "$$$$")
    .replace(/\\\(/g, "$$")
    .replace(/\\\)/g, "$$");

  if (!normalized.includes("$$")) return normalized;

  const segments = normalized.split(CODE_SEGMENT_PATTERN);
  for (let i = 0; i < segments.length; i += 2) {
    if (!segments[i].includes("$$")) continue;
    segments[i] = segments[i].replace(
      DISPLAY_MATH_PATTERN,
      (match, body: string, offset: number, full: string) => {
        if (!body.includes("\n")) return match;
        const trimmed = body.trim();
        if (!trimmed) return match;
        const prevChar = offset > 0 ? full[offset - 1] : "";
        const nextChar = full[offset + match.length] ?? "";
        const leading = prevChar && prevChar !== "\n" ? "\n" : "";
        const trailing = nextChar && nextChar !== "\n" ? "\n" : "";
        return `${leading}$$\n${trimmed}\n$$${trailing}`;
      },
    );
  }

  return segments.join("");
}

function detectMarkdownPlugins(text: string) {
  const hasMath = text.includes("$") || text.includes("\\(") || text.includes("\\[");
  const hasGfm =
    text.includes("|") ||
    text.includes("~~") ||
    text.includes("http") ||
    text.includes("www.") ||
    text.includes("@") ||
    text.includes("[");

  const remarkPlugins = hasMath
    ? hasGfm
      ? REMARK_MATH_GFM
      : REMARK_MATH
    : hasGfm
      ? REMARK_GFM
      : REMARK_EMPTY;
  const rehypePlugins = hasMath ? REHYPE_KATEX : REHYPE_EMPTY;
  return { remarkPlugins, rehypePlugins };
}

const STATIC_COMPONENTS: Partial<Components> = {
  h1: ({ children }) => (
    <h1 className="my-4 text-[1.875rem] leading-[1.2] font-semibold">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="my-4 text-[1.5rem] leading-[1.3] font-semibold">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="my-4 text-[1.25rem] leading-[1.4] font-semibold">{children}</h3>
  ),
  h4: ({ children }) => <h4 className="my-4 text-base leading-normal font-semibold">{children}</h4>,
  h5: ({ children }) => <h5 className="my-4 text-base leading-normal font-semibold">{children}</h5>,
  h6: ({ children }) => <h6 className="my-4 text-base leading-normal font-semibold">{children}</h6>,
  p: ({ children }) => <p className="my-2.5 first:mt-0 last:mb-0">{children}</p>,
  ul: ({ className, children }) => (
    <ul
      className={cn(
        "my-4 pl-6",
        {
          "list-none pl-0": className?.includes("contains-task-list"),
          "list-disc": !className?.includes("contains-task-list"),
        },
        className,
      )}
    >
      {children}
    </ul>
  ),
  ol: ({ className, children }) => (
    <ol className={cn("my-4 list-decimal pl-6", className)}>{children}</ol>
  ),
  li: ({ className, children }) => (
    <li
      className={cn(
        "mb-2 leading-normal",
        { "flex items-start": className?.includes("task-list-item") },
        className,
      )}
    >
      {children}
    </li>
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-4 border-l-4 border-gray-200 pl-4 text-gray-600 dark:border-gray-700 dark:text-gray-400">
      {children}
    </blockquote>
  ),
  code: ({ className, children }) => {
    const match = /language-(\w+)/.exec(className || "");
    const inline = !match;
    return (
      <CodeBlock inline={inline} className={className}>
        {String(children).replace(/\n$/, "")}
      </CodeBlock>
    );
  },
  pre: ({ children }) => <>{children}</>,
  hr: () => <hr className="my-8 border-0 border-t border-gray-200 dark:border-gray-800" />,
  strong: ({ children }) => <strong className="font-semibold text-inherit">{children}</strong>,
  em: ({ children }) => <em className="text-inherit italic">{children}</em>,
  u: ({ children }) => (
    <u className="text-inherit underline decoration-blue-500/60 underline-offset-4">{children}</u>
  ),
  table: ({ children }) => (
    <div className="my-2 w-full overflow-x-auto">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-gray-100 dark:bg-gray-800">{children}</thead>,
  tbody: ({ children }) => <tbody>{children}</tbody>,
  tr: ({ children }) => (
    <tr className="border-b border-gray-200 dark:border-gray-800">{children}</tr>
  ),
  th: ({ children }) => (
    <th className="border-b border-gray-300 px-3 py-2 text-left font-semibold dark:border-gray-700">
      {children}
    </th>
  ),
  td: ({ children }) => <td className="px-3 py-2 align-top">{children}</td>,
};

function resolveMarkdownUrl(url: string | undefined, baseUrl: string | undefined) {
  if (!baseUrl || !url) return url;
  try {
    return new URL(url, baseUrl).toString();
  } catch (error) {
    console.error(error);
    return url;
  }
}

function getStaticComponents(baseUrl: string | undefined, showLinks: boolean): Components {
  const key = `${showLinks ? "1" : "0"}\0${baseUrl ?? ""}`;
  const cached = staticComponentsCache.get(key);
  if (cached) return cached;

  const built: Components = {
    ...STATIC_COMPONENTS,
    a: ({ href, children }) => {
      const resolvedHref = resolveMarkdownUrl(href, baseUrl);
      return showLinks ? (
        <a
          href={resolvedHref}
          target="_blank"
          rel="noopener noreferrer"
          className="cursor-pointer text-blue-600 underline dark:text-blue-400"
        >
          {children}
        </a>
      ) : (
        children
      );
    },
    img: ({ src, alt, title }) => {
      const resolvedSrc = resolveMarkdownUrl(src, baseUrl);
      return (
        <img
          src={resolvedSrc}
          alt={alt}
          title={title}
          loading="lazy"
          decoding="async"
          className="my-4 h-auto max-w-full rounded-xs"
        />
      );
    },
  };

  if (staticComponentsCache.size >= MAX_STATIC_COMPONENTS_CACHE) {
    const oldestKey = staticComponentsCache.keys().next().value;
    if (oldestKey !== undefined) staticComponentsCache.delete(oldestKey);
  }
  staticComponentsCache.set(key, built);
  return built;
}

function renderCachedStaticMarkdown(
  text: string,
  baseUrl?: string,
  showLinks = true,
  animateBlocks = false,
): ReactElement {
  const cacheKey = `${showLinks ? "1" : "0"}\0${animateBlocks ? "1" : "0"}\0${baseUrl ?? ""}\0${text}`;
  const cached = renderedMarkdownCache.get(cacheKey);
  if (cached !== undefined) {
    renderedMarkdownCache.delete(cacheKey);
    renderedMarkdownCache.set(cacheKey, cached);
    return cached;
  }

  const processedText = preprocessMarkdownText(text);
  const { remarkPlugins, rehypePlugins } = detectMarkdownPlugins(processedText);
  const components = getStaticComponents(baseUrl, showLinks);
  const content = ReactMarkdown({
    remarkPlugins,
    rehypePlugins,
    components,
    children: processedText,
  });
  const element = animateBlocks ? (
    <div className="response-markdown-enter">{content}</div>
  ) : (
    content
  );

  if (renderedMarkdownCache.size >= MAX_RENDERED_MARKDOWN_CACHE) {
    const oldestKey = renderedMarkdownCache.keys().next().value;
    if (oldestKey !== undefined) renderedMarkdownCache.delete(oldestKey);
  }
  renderedMarkdownCache.set(cacheKey, element);
  return element;
}

export function prewarmMarkdownChunk(text: string, baseUrl?: string, showLinks = true): void {
  if (!text) return;
  renderCachedStaticMarkdown(text, baseUrl, showLinks);
}

interface MarkdownProps {
  text: string;
  baseUrl?: string;
  showLinks?: boolean;
  animateBlocks?: boolean;
  citedSources?: CitedSource[];
  citationNumbers?: ReadonlyMap<string, number>;
  onSourceClick?: (sourceId: string) => void;
}

const CitedMarkdown = memo(function CitedMarkdown({
  text,
  baseUrl,
  showLinks = true,
  animateBlocks = false,
  citedSources,
  citationNumbers,
  onSourceClick,
}: MarkdownProps) {
  const citedSourcesRef = useRef(citedSources);
  citedSourcesRef.current = citedSources;
  const citationNumbersRef = useRef(citationNumbers);
  citationNumbersRef.current = citationNumbers;
  const onSourceClickRef = useRef(onSourceClick);
  onSourceClickRef.current = onSourceClick;

  const processedText = useMemo(() => preprocessMarkdownText(text), [text]);
  const { remarkPlugins, rehypePlugins } = useMemo(
    () => detectMarkdownPlugins(processedText),
    [processedText],
  );

  const components = useMemo<Components>(
    () => ({
      ...STATIC_COMPONENTS,
      a: ({ href, children }) => {
        if (href?.startsWith("#cite-")) {
          const sourceId = href.replace("#cite-", "");
          const sources = citedSourcesRef.current;
          const sourceIndex = sources?.findIndex((s) => s.id === sourceId) ?? -1;
          const number =
            citationNumbersRef.current?.get(sourceId) ??
            (sourceIndex !== -1 ? sourceIndex + 1 : "?");
          const source = sources?.find((s) => s.id === sourceId);
          const documentId = source?.documentId || sourceId;
          const title = source?.title || "Unknown source";
          const citeText = source?.text || "";

          return (
            <Tooltip
              as="span"
              text={
                <div className="flex max-h-40 w-full flex-col">
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      onSourceClickRef.current?.(documentId);
                    }}
                    className="sticky top-0 z-10 shrink-0 cursor-pointer truncate rounded-t-xs border-b border-gray-200 bg-gray-50 px-3 py-2 text-sm font-semibold transition-colors dark:border-gray-700 dark:bg-gray-900"
                  >
                    {title}
                  </div>
                  <div className="overflow-y-auto p-3 text-sm leading-relaxed wrap-break-word whitespace-pre-wrap text-gray-700 dark:text-gray-300">
                    <Markdown text={citeText} baseUrl={baseUrl} showLinks={false} />
                  </div>
                </div>
              }
              position="top"
            >
              <span className="mx-0.5 inline-flex align-text-top">
                <Chip
                  size="sm"
                  onClick={() => onSourceClickRef.current?.(documentId)}
                  className="h-4 min-h-0! px-1.5! py-0! text-[0.65rem]!"
                >
                  {number}
                </Chip>
              </span>
            </Tooltip>
          );
        }

        const resolvedHref = resolveMarkdownUrl(href, baseUrl);
        return showLinks ? (
          <a
            href={resolvedHref}
            target="_blank"
            rel="noopener noreferrer"
            className="cursor-pointer text-blue-600 underline dark:text-blue-400"
          >
            {children}
          </a>
        ) : (
          children
        );
      },
      img: ({ src, alt, title }) => {
        const resolvedSrc = resolveMarkdownUrl(src, baseUrl);
        return (
          <img
            src={resolvedSrc}
            alt={alt}
            title={title}
            loading="lazy"
            decoding="async"
            className="my-4 h-auto max-w-full rounded-xs"
          />
        );
      },
    }),
    [baseUrl, showLinks],
  );

  const content = (
    <ReactMarkdown
      remarkPlugins={remarkPlugins}
      rehypePlugins={rehypePlugins}
      components={components}
    >
      {processedText}
    </ReactMarkdown>
  );

  return animateBlocks ? <div className="response-markdown-enter">{content}</div> : content;
});

export const Markdown = memo(function Markdown(props: MarkdownProps) {
  if (!props.citedSources && !props.onSourceClick) {
    return renderCachedStaticMarkdown(
      props.text,
      props.baseUrl,
      props.showLinks ?? true,
      props.animateBlocks ?? false,
    );
  }
  return <CitedMarkdown {...props} />;
});
