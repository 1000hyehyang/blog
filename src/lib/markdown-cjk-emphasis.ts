import type { Root } from "mdast";

const WHITESPACE_RE = /\s/u;
const PUNCTUATION_RE = /[\p{P}\p{S}]/u;
const CJK_RE =
  /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const ASCII_PUNCTUATION_RE = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/;

const INLINE_PARENTS = new Set([
  "paragraph",
  "heading",
  "strong",
  "emphasis",
  "delete",
  "link",
  "linkReference",
  "tableCell",
  "underline",
]);

type MdastNode = {
  type: string;
  value?: string;
  children?: MdastNode[];
  position?: {
    start?: { offset?: number };
    end?: { offset?: number };
  };
};

type DelimiterMarker = "**" | "*" | "~~";
type EmphasisNodeType = "strong" | "emphasis" | "delete";
export type MarkedEmphasisTokenType = "strong" | "em" | "del";

type MarkerSpec = {
  mdastType: EmphasisNodeType;
  markedType: MarkedEmphasisTokenType;
};

const MARKER_SPECS: Record<DelimiterMarker, MarkerSpec> = {
  "**": { mdastType: "strong", markedType: "strong" },
  "*": { mdastType: "emphasis", markedType: "em" },
  "~~": { mdastType: "delete", markedType: "del" },
};

type DelimiterToken = {
  kind: "delimiter";
  marker: DelimiterMarker;
  canOpen: boolean;
  canClose: boolean;
};

type AtomToken = {
  kind: "node";
  node: MdastNode;
};

type InlineToken = DelimiterToken | AtomToken;

export type CjkEmphasisMatch = {
  type: MarkedEmphasisTokenType;
  raw: string;
  text: string;
};

function isWhitespace(char: string | undefined): boolean {
  return char !== undefined && WHITESPACE_RE.test(char);
}

function isPunctuation(char: string | undefined): boolean {
  return char !== undefined && PUNCTUATION_RE.test(char);
}

function isCjk(char: string | undefined): boolean {
  return char !== undefined && CJK_RE.test(char);
}

function isStandardLeftFlanking(
  prev: string | undefined,
  next: string | undefined,
): boolean {
  if (!next || isWhitespace(next)) return false;
  if (!isPunctuation(next)) return true;
  return !prev || isWhitespace(prev) || isPunctuation(prev);
}

function isStandardRightFlanking(
  prev: string | undefined,
  next: string | undefined,
): boolean {
  if (!prev || isWhitespace(prev)) return false;
  if (!isPunctuation(prev)) return true;
  return !next || isWhitespace(next) || isPunctuation(next);
}

function isCjkLeftFlanking(
  prev: string | undefined,
  next: string | undefined,
): boolean {
  if (isStandardLeftFlanking(prev, next)) return true;
  return Boolean(next && !isWhitespace(next) && isCjk(prev));
}

function isCjkRightFlanking(
  prev: string | undefined,
  next: string | undefined,
): boolean {
  if (isStandardRightFlanking(prev, next)) return true;
  return Boolean(prev && !isWhitespace(prev) && isCjk(next));
}

function prevCodePoint(text: string, index: number): string | undefined {
  if (index <= 0) return undefined;
  const code = text.codePointAt(index - 1);
  if (code === undefined) return undefined;
  // Handle UTF-16 surrogate pairs cleanly.
  if (index >= 2) {
    const pair = text.codePointAt(index - 2);
    if (pair !== undefined && pair > 0xffff) {
      return String.fromCodePoint(pair);
    }
  }
  return String.fromCodePoint(code);
}

function nextCodePoint(text: string, index: number): string | undefined {
  if (index >= text.length) return undefined;
  const code = text.codePointAt(index);
  return code === undefined ? undefined : String.fromCodePoint(code);
}

function boundaryChar(
  node: MdastNode | undefined,
  edge: "start" | "end",
): string | undefined {
  if (!node) return undefined;
  if (typeof node.value === "string" && node.value.length > 0) {
    return edge === "start"
      ? nextCodePoint(node.value, 0)
      : prevCodePoint(node.value, node.value.length);
  }
  if (node.children?.length) {
    const child =
      edge === "start"
        ? node.children[0]
        : node.children[node.children.length - 1];
    return boundaryChar(child, edge);
  }
  return undefined;
}

function findEscapedIndices(
  value: string,
  rawSlice: string | undefined,
): Set<number> | null {
  if (!rawSlice || !rawSlice.includes("\\")) return null;

  const escaped = new Set<number>();
  let r = 0;
  let v = 0;

  while (r < rawSlice.length && v < value.length) {
    if (
      rawSlice[r] === "\\" &&
      r + 1 < rawSlice.length &&
      ASCII_PUNCTUATION_RE.test(rawSlice[r + 1]) &&
      rawSlice[r + 1] === value[v]
    ) {
      escaped.add(v);
      r += 2;
      v += 1;
      continue;
    }

    if (rawSlice[r] === value[v]) {
      r += 1;
      v += 1;
      continue;
    }

    // Advance past HTML character references (e.g. &quot;) if present in raw slice.
    if (rawSlice[r] === "&") {
      const semi = rawSlice.indexOf(";", r + 1);
      if (semi !== -1 && semi - r <= 32) {
        r = semi + 1;
        v += 1;
        continue;
      }
    }

    r += 1;
  }

  return escaped.size > 0 ? escaped : null;
}

function splitRunIntoMarkers(
  char: "*" | "~",
  runLength: number,
  canOpen: boolean,
  canClose: boolean,
): DelimiterMarker[] | null {
  if (char === "~") {
    return runLength === 2 ? ["~~"] : null;
  }
  if (runLength === 1) return ["*"];
  if (runLength === 2) return ["**"];
  if (runLength === 3) {
    // Open outer ** then inner *; close inner * then outer **.
    return canClose && !canOpen ? ["*", "**"] : ["**", "*"];
  }
  return null;
}

function tokenizeTextNode(
  node: MdastNode,
  prevNode: MdastNode | undefined,
  nextNode: MdastNode | undefined,
  source: string | undefined,
): InlineToken[] {
  const value = node.value ?? "";
  if (!value.includes("*") && !value.includes("~")) {
    return [{ kind: "node", node }];
  }

  const startOffset = node.position?.start?.offset;
  const endOffset = node.position?.end?.offset;
  const rawSlice =
    source !== undefined && startOffset !== undefined && endOffset !== undefined
      ? source.slice(startOffset, endOffset)
      : undefined;
  const escaped = findEscapedIndices(value, rawSlice);

  const tokens: InlineToken[] = [];
  let plainStart = 0;
  let index = 0;

  const pushPlain = (end: number) => {
    if (end > plainStart) {
      tokens.push({
        kind: "node",
        node: { type: "text", value: value.slice(plainStart, end) },
      });
    }
  };

  while (index < value.length) {
    const ch = value[index];
    if ((ch !== "*" && ch !== "~") || escaped?.has(index)) {
      index += 1;
      continue;
    }

    let runEnd = index;
    while (
      runEnd < value.length &&
      value[runEnd] === ch &&
      !escaped?.has(runEnd)
    ) {
      runEnd += 1;
    }
    const runLength = runEnd - index;

    const prev =
      index > 0 ? prevCodePoint(value, index) : boundaryChar(prevNode, "end");
    const next =
      runEnd < value.length
        ? nextCodePoint(value, runEnd)
        : boundaryChar(nextNode, "start");

    const canOpen = isCjkLeftFlanking(prev, next);
    const canClose = isCjkRightFlanking(prev, next);
    const markers =
      canOpen || canClose
        ? splitRunIntoMarkers(ch, runLength, canOpen, canClose)
        : null;

    if (markers) {
      pushPlain(index);
      for (const marker of markers) {
        tokens.push({ kind: "delimiter", marker, canOpen, canClose });
      }
      plainStart = runEnd;
    }

    index = runEnd;
  }

  pushPlain(value.length);
  return tokens;
}

function appendNode(target: MdastNode[], node: MdastNode): void {
  const last = target[target.length - 1];
  if (
    last &&
    last.type === "text" &&
    node.type === "text" &&
    typeof last.value === "string" &&
    typeof node.value === "string"
  ) {
    last.value += node.value;
    return;
  }
  target.push(node);
}

function resolveInlineTokens(tokens: InlineToken[]): MdastNode[] | null {
  type OutputEntry =
    | { kind: "node"; node: MdastNode }
    | { kind: "delimiter"; marker: DelimiterMarker; canOpen: boolean };

  const output: OutputEntry[] = [];
  const openStack: number[] = [];
  let matchedAny = false;

  for (const token of tokens) {
    if (token.kind === "node") {
      output.push({ kind: "node", node: token.node });
      continue;
    }

    if (token.canClose) {
      let matchStackPos = -1;
      for (let i = openStack.length - 1; i >= 0; i -= 1) {
        const entry = output[openStack[i]];
        if (entry?.kind === "delimiter" && entry.marker === token.marker) {
          // Ensure non-empty content between opener and closer.
          if (openStack[i] + 1 < output.length) {
            matchStackPos = i;
          }
          break;
        }
      }

      if (matchStackPos !== -1) {
        const openerIndex = openStack[matchStackPos];
        // Discard the matched opener and any unclosed delimiters inside it.
        openStack.length = matchStackPos;

        const innerEntries = output.splice(openerIndex + 1);
        const children: MdastNode[] = [];
        for (const inner of innerEntries) {
          appendNode(
            children,
            inner.kind === "node"
              ? inner.node
              : { type: "text", value: inner.marker },
          );
        }

        output[openerIndex] = {
          kind: "node",
          node: {
            type: MARKER_SPECS[token.marker].mdastType,
            children,
          },
        };
        matchedAny = true;
        continue;
      }
    }

    if (token.canOpen) {
      openStack.push(output.length);
      output.push({
        kind: "delimiter",
        marker: token.marker,
        canOpen: true,
      });
    } else {
      output.push({
        kind: "node",
        node: { type: "text", value: token.marker },
      });
    }
  }

  if (!matchedAny) return null;

  const result: MdastNode[] = [];
  for (const entry of output) {
    appendNode(
      result,
      entry.kind === "node"
        ? entry.node
        : { type: "text", value: entry.marker },
    );
  }
  return result;
}

const NODE_TYPE_TO_MARKER: Partial<Record<string, DelimiterMarker>> = {
  strong: "**",
  emphasis: "*",
  delete: "~~",
};

function hasMispairedDelimiter(
  node: MdastNode,
  marker: DelimiterMarker,
): boolean {
  if (node.type === "text") {
    return typeof node.value === "string" && node.value.includes(marker);
  }
  if (NODE_TYPE_TO_MARKER[node.type] === marker) {
    return true;
  }
  if (!INLINE_PARENTS.has(node.type) || !node.children?.length) return false;
  return node.children.some((child) => hasMispairedDelimiter(child, marker));
}

function shouldUnwindNode(
  node: MdastNode,
  marker: DelimiterMarker,
  unwindMarkers: ReadonlySet<DelimiterMarker>,
): boolean {
  if (!node.children?.length) return false;
  if (unwindMarkers.has(marker)) return true;
  return node.children.some((child) => hasMispairedDelimiter(child, marker));
}

function buildDelimiterToken(
  marker: DelimiterMarker,
  prev: string | undefined,
  next: string | undefined,
): DelimiterToken {
  return {
    kind: "delimiter",
    marker,
    canOpen: isCjkLeftFlanking(prev, next),
    canClose: isCjkRightFlanking(prev, next),
  };
}

function tokenizeChildren(
  children: readonly MdastNode[],
  source: string | undefined,
  unwindMarkers: ReadonlySet<DelimiterMarker> = new Set(),
): InlineToken[] {
  const tokens: InlineToken[] = [];
  for (let i = 0; i < children.length; i += 1) {
    const child = children[i];
    const prevNode = children[i - 1];
    const nextNode = children[i + 1];

    if (child.type === "text") {
      tokens.push(...tokenizeTextNode(child, prevNode, nextNode, source));
      continue;
    }

    const marker = NODE_TYPE_TO_MARKER[child.type];
    // If CommonMark mis-paired across a CJK-blocked delimiter, unwind so all pairs resolve cleanly.
    if (
      marker &&
      child.children?.length &&
      shouldUnwindNode(child, marker, unwindMarkers)
    ) {
      const nestedUnwind = new Set(unwindMarkers);
      nestedUnwind.add(marker);
      tokens.push(
        buildDelimiterToken(
          marker,
          boundaryChar(prevNode, "end"),
          boundaryChar(child.children[0], "start"),
        ),
      );
      tokens.push(...tokenizeChildren(child.children, source, nestedUnwind));
      tokens.push(
        buildDelimiterToken(
          marker,
          boundaryChar(child.children[child.children.length - 1], "end"),
          boundaryChar(nextNode, "start"),
        ),
      );
      continue;
    }

    tokens.push({ kind: "node", node: child });
  }
  return tokens;
}

/**
 * Remark plugin that resolves CommonMark-blocked CJK emphasis (`**`, `*`, `~~`)
 * when punctuation borders a CJK character (e.g. `**오미쿠지(おみくじ)**라는`, `**"텍스트"**를`).
 */
export function remarkCjkEmphasis() {
  return (tree: Root, file?: unknown) => {
    const source =
      file !== undefined && file !== null ? String(file) : undefined;

    function visit(node: MdastNode): void {
      const { children } = node;
      if (!children?.length) return;

      for (const child of children) {
        visit(child);
      }

      if (!INLINE_PARENTS.has(node.type)) return;
      const hasCandidate = children.some((child) => {
        if (child.type === "text" && typeof child.value === "string") {
          return child.value.includes("*") || child.value.includes("~");
        }
        const marker = NODE_TYPE_TO_MARKER[child.type];
        return Boolean(
          marker &&
          child.children?.some((grandchild) =>
            hasMispairedDelimiter(grandchild, marker),
          ),
        );
      });
      if (!hasCandidate) return;

      const tokens = tokenizeChildren(children, source);
      const resolved = resolveInlineTokens(tokens);
      if (resolved) {
        node.children = resolved;
      }
    }

    visit(tree as MdastNode);
  };
}

function skipCodeSpan(src: string, start: number): number {
  let ticks = 0;
  while (start + ticks < src.length && src[start + ticks] === "`") {
    ticks += 1;
  }
  const fence = "`".repeat(ticks);
  let pos = start + ticks;
  while (pos < src.length) {
    const found = src.indexOf(fence, pos);
    if (found === -1) return start + ticks;
    const after = found + ticks;
    const beforeOk = found === start + ticks || src[found - 1] !== "`";
    const afterOk = after === src.length || src[after] !== "`";
    if (beforeOk && afterOk) return after;
    pos = found + 1;
  }
  return start + ticks;
}

function readMarkerAtStart(src: string): DelimiterMarker | null {
  const ch = src[0];
  if (ch !== "*" && ch !== "~") return null;

  let runLength = 0;
  while (runLength < src.length && src[runLength] === ch) {
    runLength += 1;
  }

  if (ch === "~") return runLength === 2 ? "~~" : null;
  if (runLength === 2) return "**";
  if (runLength === 1) return "*";
  return null;
}

export function findNextCjkEmphasisStart(src: string): number {
  const match = /[*~]/.exec(src);
  return match ? match.index : -1;
}

/**
 * Matches a CJK-relaxed emphasis span (`**`, `*`, `~~`) at the start of `src`
 * ONLY when standard CommonMark flanking rules would reject either boundary.
 * Used by the TipTap markdown tokenizer so reloading saved posts matches viewer output.
 */
export function matchCjkEmphasisAtStart(
  src: string,
  prevChar: string | undefined,
): CjkEmphasisMatch | null {
  const marker = readMarkerAtStart(src);
  if (!marker) return null;

  const markerChar = marker[0];
  const markerLen = marker.length;
  const openNext = nextCodePoint(src, markerLen);
  if (!isCjkLeftFlanking(prevChar, openNext)) return null;
  const openNeedsCjk = !isStandardLeftFlanking(prevChar, openNext);

  let index = markerLen;
  while (index < src.length) {
    const ch = src[index];

    if (ch === "\\") {
      index += 2;
      continue;
    }

    if (ch === "`") {
      index = skipCodeSpan(src, index);
      continue;
    }

    if (ch === "\n" && src[index + 1] === "\n") {
      return null;
    }

    if (ch === markerChar) {
      let runEnd = index;
      while (runEnd < src.length && src[runEnd] === markerChar) {
        runEnd += 1;
      }
      const runLength = runEnd - index;

      if (runLength === markerLen && index > markerLen) {
        const closePrev = prevCodePoint(src, index);
        const closeNext = nextCodePoint(src, runEnd);
        const canClose = isCjkRightFlanking(closePrev, closeNext);

        if (canClose) {
          const closeNeedsCjk = !isStandardRightFlanking(closePrev, closeNext);
          // Let marked's built-in CommonMark tokenizer handle standard cases untouched.
          if (!openNeedsCjk && !closeNeedsCjk) return null;

          return {
            type: MARKER_SPECS[marker].markedType,
            raw: src.slice(0, runEnd),
            text: src.slice(markerLen, index),
          };
        }

        // Do not span across a pure opener of the same marker (e.g. unclosed opener before a valid span).
        if (isCjkLeftFlanking(closePrev, closeNext)) {
          return null;
        }
      }

      index = runEnd;
      continue;
    }

    index += 1;
  }

  return null;
}
