import type { Transaction } from "@tiptap/pm/state";
import { asImageGroup } from "@/lib/image-group";

export function nextCoverImageSrc(transaction: Transaction, src: string) {
  if (!src) return src;
  let previousPosition = -1;
  let previousIndex = 0;
  transaction.before.descendants((node, position) => {
    if (previousPosition !== -1) return false;
    if (node.type.name !== "image") return;
    const group = asImageGroup(node.attrs);
    const index = group
      ? group.images.findIndex((image) => image.src === src)
      : node.attrs.src === src
        ? 0
        : -1;
    if (index !== -1) {
      previousPosition = position;
      previousIndex = index;
    }
  });
  if (previousPosition === -1) return src;
  let mappedPosition = previousPosition;
  let deleted = false;
  for (const map of transaction.mapping.maps) {
    map.forEach((oldStart, oldEnd, newStart, newEnd) => {
      if (
        oldStart <= mappedPosition &&
        mappedPosition < oldEnd &&
        newStart === newEnd
      )
        deleted = true;
    });
    if (deleted) break;
    mappedPosition = map.map(mappedPosition);
  }
  const replacement = deleted ? null : transaction.doc.nodeAt(mappedPosition);
  const group =
    replacement?.type.name === "image" ? asImageGroup(replacement.attrs) : null;
  if (
    replacement?.type.name === "image" &&
    (replacement.attrs.src === src ||
      group?.images.some((image) => image.src === src))
  )
    return src;
  let stillPresent = false;
  transaction.doc.descendants((node) => {
    if (stillPresent) return false;
    if (node.type.name !== "image") return;
    if (
      node.attrs.src === src ||
      asImageGroup(node.attrs)?.images.some((image) => image.src === src)
    )
      stillPresent = true;
  });
  if (stillPresent) return src;
  if (replacement?.type.name !== "image") return "";
  return group
    ? group.images[Math.min(previousIndex, group.images.length - 1)].src
    : replacement.attrs.src;
}
