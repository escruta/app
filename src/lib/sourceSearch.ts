export interface SourceSearchIndex {
  query: string;
  cumulative: Int32Array;
  total: number;
}

export interface SourceSearchMatchLocation {
  chunkIndex: number;
  localIndex: number;
}

export interface SourceSearchFocusMatch extends SourceSearchMatchLocation {
  globalIndex: number;
}

export function escapeSearchQuery(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildSourceSearchIndex(
  chunks: readonly string[],
  query: string,
): SourceSearchIndex {
  const trimmedQuery = query.trim();
  const cumulative = new Int32Array(chunks.length + 1);

  if (!trimmedQuery) {
    return { query: "", cumulative, total: 0 };
  }

  const pattern = new RegExp(escapeSearchQuery(trimmedQuery), "gi");
  let total = 0;

  for (let i = 0; i < chunks.length; i++) {
    pattern.lastIndex = 0;
    let chunkMatches = 0;
    while (pattern.exec(chunks[i]) !== null) {
      chunkMatches++;
    }
    total += chunkMatches;
    cumulative[i + 1] = total;
  }

  return { query: trimmedQuery, cumulative, total };
}

export function locateSourceSearchMatch(
  cumulative: Int32Array,
  matchIndex: number,
): SourceSearchMatchLocation | null {
  const chunkCount = Math.max(0, cumulative.length - 1);
  const total = cumulative[chunkCount] ?? 0;
  if (chunkCount === 0 || matchIndex < 0 || matchIndex >= total) return null;

  let low = 0;
  let high = chunkCount - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (cumulative[mid] <= matchIndex) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  const previous = cumulative[low];
  if (matchIndex >= cumulative[low + 1]) return null;

  return {
    chunkIndex: low,
    localIndex: matchIndex - previous,
  };
}

const IGNORED_TEXT_ANCESTOR_SELECTOR = "script, style, noscript, .katex-mathml, [hidden]";
const BLOCK_ANCESTOR_SELECTOR =
  "p, div, li, ul, ol, h1, h2, h3, h4, h5, h6, blockquote, pre, table, thead, tbody, tr, th, td, dl, dt, dd, section, article";

function findTextNodeIndex(starts: readonly number[], offset: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (starts[mid] <= offset) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return low;
}

export function findSourceSearchRanges(root: HTMLElement, query: string): Range[] {
  const trimmedQuery = query.trim();
  if (!trimmedQuery) return [];

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue) return NodeFilter.FILTER_REJECT;
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest(IGNORED_TEXT_ANCESTOR_SELECTOR)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const nodes: Text[] = [];
  const starts: number[] = [];
  let fullText = "";
  let previousBlock: Element | null = null;

  let current = walker.nextNode();
  while (current) {
    const textNode = current as Text;
    const value = textNode.nodeValue ?? "";
    if (value) {
      const block = textNode.parentElement?.closest(BLOCK_ANCESTOR_SELECTOR) ?? null;
      if (previousBlock !== null && block !== previousBlock) {
        fullText += "\n";
      }
      previousBlock = block;
      starts.push(fullText.length);
      nodes.push(textNode);
      fullText += value;
    }
    current = walker.nextNode();
  }

  if (nodes.length === 0) return [];

  const pattern = new RegExp(escapeSearchQuery(trimmedQuery), "gi");
  const ranges: Range[] = [];
  let match: RegExpExecArray | null = pattern.exec(fullText);

  while (match !== null) {
    const start = match.index;
    const end = start + match[0].length;
    if (end > start) {
      const startNodeIndex = findTextNodeIndex(starts, start);
      const endNodeIndex = findTextNodeIndex(starts, end - 1);
      const startNode = nodes[startNodeIndex];
      const endNode = nodes[endNodeIndex];

      if (startNode && endNode) {
        const range = document.createRange();
        const startOffset = Math.max(0, start - starts[startNodeIndex]);
        const endOffset = Math.min(
          endNode.nodeValue?.length ?? 0,
          Math.max(0, end - starts[endNodeIndex]),
        );
        range.setStart(startNode, startOffset);
        range.setEnd(endNode, endOffset);
        ranges.push(range);
      }
    }
    match = pattern.exec(fullText);
  }

  return ranges;
}

const SEARCH_MATCH_HIGHLIGHT_NAME = "escruta-source-search-match";
const SEARCH_ACTIVE_HIGHLIGHT_NAME = "escruta-source-search-active";

interface ChunkHighlightRanges {
  ranges: Range[];
  activeRange: Range | null;
}

const highlightOwners = new Map<string, Map<number, ChunkHighlightRanges>>();

function getHighlightRegistry(): HighlightRegistry | null {
  if (typeof CSS === "undefined" || typeof Highlight === "undefined") return null;
  return CSS.highlights ?? null;
}

function syncCustomHighlights(): void {
  const registry = getHighlightRegistry();
  if (!registry) return;

  const matchRanges: Range[] = [];
  const activeRanges: Range[] = [];

  for (const chunks of highlightOwners.values()) {
    for (const { ranges, activeRange } of chunks.values()) {
      for (const range of ranges) matchRanges.push(range);
      if (activeRange) activeRanges.push(activeRange);
    }
  }

  if (matchRanges.length > 0) {
    registry.set(SEARCH_MATCH_HIGHLIGHT_NAME, new Highlight(...matchRanges));
  } else {
    registry.delete(SEARCH_MATCH_HIGHLIGHT_NAME);
  }

  if (activeRanges.length > 0) {
    const activeHighlight = new Highlight(...activeRanges);
    activeHighlight.priority = 1;
    registry.set(SEARCH_ACTIVE_HIGHLIGHT_NAME, activeHighlight);
  } else {
    registry.delete(SEARCH_ACTIVE_HIGHLIGHT_NAME);
  }
}

export function setSourceChunkHighlights(
  ownerId: string,
  chunkIndex: number,
  ranges: Range[],
  activeRange: Range | null,
): void {
  let owner = highlightOwners.get(ownerId);
  if (!owner) {
    owner = new Map();
    highlightOwners.set(ownerId, owner);
  }
  owner.set(chunkIndex, { ranges, activeRange });
  syncCustomHighlights();
}

export function clearSourceChunkHighlights(ownerId: string, chunkIndex: number): void {
  const owner = highlightOwners.get(ownerId);
  if (!owner) return;
  if (!owner.delete(chunkIndex)) return;
  if (owner.size === 0) highlightOwners.delete(ownerId);
  syncCustomHighlights();
}
