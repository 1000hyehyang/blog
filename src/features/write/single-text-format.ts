import {
  combineTransactionSteps,
  Extension,
  getChangedRanges,
} from "@tiptap/core";
import { isHistoryTransaction } from "@tiptap/pm/history";
import type { Mark } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import { AddMarkStep } from "@tiptap/pm/transform";

const formats = new Set(["bold", "italic", "underline", "strike"]);
const isFormat = (mark: Mark) => formats.has(mark.type.name);

export const SingleTextFormat = Extension.create({
  name: "singleTextFormat",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        appendTransaction(transactions, previous, state) {
          if (transactions.some(isHistoryTransaction)) return null;

          // At a caret the next input style lives in stored marks, outside the document.
          const stored = state.storedMarks;
          if (stored && stored.filter(isFormat).length > 1) {
            const before =
              previous.storedMarks ?? previous.selection.$from.marks();
            const added = stored.find(
              (mark) => isFormat(mark) && !mark.isInSet(before),
            );
            if (added)
              return state.tr.setStoredMarks(
                stored.filter((mark) => !isFormat(mark) || mark === added),
              );
          }

          // Limit changes to newly formatted or pasted ranges. Loading a post must preserve its marks.
          const added = transactions
            .flatMap((tr) => tr.steps)
            .findLast(
              (step): step is AddMarkStep =>
                step instanceof AddMarkStep && isFormat(step.mark),
            );
          const pasted = transactions.some((tr) =>
            ["paste", "drop"].includes(tr.getMeta("uiEvent")),
          );
          if (!added && !pasted) return null;

          const changes =
            transactions.length === 1
              ? transactions[0]
              : combineTransactionSteps(previous.doc, [...transactions]);
          const tr = state.tr;
          for (const {
            newRange: { from, to },
          } of getChangedRanges(changes)) {
            if (from >= to) continue;
            state.doc.nodesBetween(from, to, (node, pos) => {
              const marks = node.marks.filter(isFormat);
              if (marks.length < 2) return;
              const keep = added?.mark.type.isInSet(marks) ?? marks[0];
              for (const mark of marks) {
                if (mark !== keep)
                  tr.removeMark(
                    Math.max(from, pos),
                    Math.min(to, pos + node.nodeSize),
                    mark,
                  );
              }
            });
          }
          return tr.docChanged ? tr : null;
        },
      }),
    ];
  },
});
