import { useState } from "react";
import {
  Alert,
  AlertContent,
  AlertDescription,
  AlertIcon,
  AlertTitle,
} from "@/components/ui/alert";
import { removeDamagedDraft, type DamagedDraft } from "./local-drafts";

export function DamagedDrafts({ drafts }: { drafts: DamagedDraft[] }) {
  const [error, setError] = useState("");
  if (!drafts.length) return null;
  return (
    <section aria-label="복구가 필요한 임시 저장본" className="mb-4">
      <Alert variant="warning">
        <AlertIcon />
        <AlertContent>
          <AlertTitle>
            임시 저장본 {drafts.length}개를 읽지 못했습니다
          </AlertTitle>
          <AlertDescription>
            <p>원문은 보존되어 있으며 내려받을 수 있습니다.</p>
            {error && (
              <Alert variant="destructive" className="mt-3">
                <AlertIcon />
                <AlertContent>
                  <AlertTitle>{error}</AlertTitle>
                </AlertContent>
              </Alert>
            )}
            <ul className="mt-3 space-y-2">
              {drafts.map((draft, index) => (
                <li
                  key={draft.key}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2"
                >
                  <span className="font-mono text-xs text-foreground">
                    {draft.key}
                  </span>
                  <a
                    href={`data:application/json;charset=utf-8,${encodeURIComponent(draft.raw)}`}
                    download={`draft-recovery-${index + 1}.json`}
                    className="text-xs font-medium text-foreground underline underline-offset-4"
                  >
                    원문 내려받기
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      if (
                        !window.confirm(
                          "복구가 필요한 임시 저장본을 삭제할까요? 필요한 원문을 먼저 내려받아 주세요.",
                        )
                      )
                        return;
                      try {
                        await removeDamagedDraft(draft);
                        setError("");
                      } catch (cause) {
                        setError(
                          cause instanceof Error
                            ? cause.message
                            : "삭제하지 못했습니다.",
                        );
                      }
                    }}
                  >
                    손상된 저장본 삭제
                  </button>
                </li>
              ))}
            </ul>
          </AlertDescription>
        </AlertContent>
      </Alert>
    </section>
  );
}
