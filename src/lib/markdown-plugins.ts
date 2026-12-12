import type { Root } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

import { remarkUnderline } from "./markdown-underline";
import { remarkHeadingIds } from "./markdown-headings";

export const markdownPlugins = [remarkGfm, remarkUnderline, remarkHeadingIds];

const markdown = unified().use(remarkParse).use(markdownPlugins);

export function parseMarkdown(source: string) {
  return markdown.runSync(markdown.parse(source), source) as Root;
}
