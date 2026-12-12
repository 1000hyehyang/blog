import type { Root } from "mdast";

type Node = {
  type: string;
  value?: string;
  children?: Node[];
  data?: unknown;
};

const inlineParents = new Set([
  "paragraph",
  "heading",
  "strong",
  "emphasis",
  "delete",
  "link",
  "linkReference",
  "tableCell",
]);

export function remarkUnderline() {
  function visit(node: Node) {
    const { children } = node;
    if (!children) return;
    children.forEach(visit);
    if (
      !inlineParents.has(node.type) ||
      !children.some((child) => child.type === "html")
    )
      return;

    const result: Node[] = [];
    let start = -1;
    for (const child of children) {
      const tag =
        child.type === "html" ? child.value?.toLowerCase() : undefined;
      if (tag === "<u>") start = result.length;
      if (tag === "</u>" && start >= 0 && result.length > start + 1) {
        result[start] = {
          type: "underline",
          data: { hName: "u" },
          children: result.splice(start + 1),
        };
      } else {
        result.push(child);
      }
      if (tag === "</u>") start = -1;
    }
    node.children = result;
  }

  return (tree: Root) => visit(tree);
}
