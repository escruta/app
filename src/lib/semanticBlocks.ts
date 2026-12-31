export interface SemanticBlockSplit {
  complete: string;
  rest: string;
}

const FENCE_OPEN_PATTERN = /^ {0,3}(`{3,}|~{3,})/;
const HEADING_PATTERN = /^ {0,3}#{1,6}(?:[ \t]|$)/;
const HORIZONTAL_RULE_PATTERN = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const DISPLAY_MATH_PATTERN = /(?<!\\)\$\$/g;

function countDisplayMathDelimiters(line: string): number {
  return line.match(DISPLAY_MATH_PATTERN)?.length ?? 0;
}

function isFenceClosing(line: string, fence: { char: string; length: number }): boolean {
  const match = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
  if (!match) return false;
  const marker = match[1];
  return marker[0] === fence.char && marker.length >= fence.length;
}

/**
 * Splits streamed markdown into complete semantic blocks and an incomplete tail.
 *
 * Blocks are only released when they are structurally complete (blank-line
 * separated paragraphs/lists/tables, headings, horizontal rules, closed code
 * fences, and closed display-math blocks). The returned `rest` must be kept
 * until more streamed text arrives or the stream finishes.
 */
export function splitSemanticBlocks(text: string): SemanticBlockSplit {
  if (!text) return { complete: "", rest: "" };

  let fence: { char: string; length: number } | null = null;
  let inDisplayMath = false;
  let commitIndex = 0;
  let lineStart = 0;

  while (lineStart < text.length) {
    const newlineIndex = text.indexOf("\n", lineStart);
    if (newlineIndex === -1) break;

    const lineEnd = newlineIndex + 1;
    const line = text.slice(lineStart, newlineIndex).replace(/\r$/, "");
    const trimmed = line.trim();

    if (fence) {
      if (isFenceClosing(line, fence)) {
        fence = null;
        commitIndex = lineEnd;
      }
    } else if (inDisplayMath) {
      if (countDisplayMathDelimiters(line) > 0) {
        inDisplayMath = false;
        commitIndex = lineEnd;
      }
    } else if (trimmed === "") {
      commitIndex = lineEnd;
    } else {
      const fenceMatch = FENCE_OPEN_PATTERN.exec(line);
      if (fenceMatch) {
        const marker = fenceMatch[1];
        fence = { char: marker[0], length: marker.length };
      } else {
        const mathDelimiters = countDisplayMathDelimiters(line);
        if (mathDelimiters > 0) {
          if (mathDelimiters % 2 === 1) {
            inDisplayMath = true;
          } else {
            commitIndex = lineEnd;
          }
        } else if (HEADING_PATTERN.test(line) || HORIZONTAL_RULE_PATTERN.test(line)) {
          commitIndex = lineEnd;
        }
      }
    }

    lineStart = lineEnd;
  }

  const complete = text.slice(0, commitIndex);
  if (!complete.trim()) {
    return { complete: "", rest: text };
  }

  return { complete, rest: text.slice(commitIndex) };
}
