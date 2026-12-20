import { LockKeyhole, LockKeyholeOpen } from "lucide-react";
import Image from "next/image";
import { useState, type FormEvent } from "react";
import {
  Alert,
  AlertContent,
  AlertIcon,
  AlertTitle,
} from "@/components/ui/alert";
import { defaultAvatar } from "@/domain/avatar";
import {
  COMMENT_BODY_MAX_LENGTH,
  NICKNAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "@/domain/comment-limits";
import type {
  CommentAccess,
  DiscussionAction,
  EditToken,
} from "@/domain/discussion";
import { siteConfig } from "@/config/site";
import styles from "./discussion.module.css";
import { AvatarButton } from "./avatar";

const formLabel = {
  create: "댓글 작성",
  reply: "답글 등록",
  edit: "댓글 수정",
};
export type Controls = {
  admin: boolean;
  busy: boolean;
  submit: (action: DiscussionAction) => Promise<CommentAccess | undefined>;
};

export type EditDraft = {
  body: string;
  secret: boolean;
  editToken?: EditToken;
};

type FormProps = Controls &
  (
    | { mode: "create" }
    | {
        mode: "reply";
        id: string;
        defaultSecret?: boolean;
        parentToken?: EditToken;
        close: () => void;
      }
    | {
        mode: "edit";
        id: string;
        access: EditDraft;
        reauthorize: (button: HTMLElement) => void;
        close: () => void;
      }
  );

export function CommentForm(props: FormProps) {
  const { mode, admin, busy, submit } = props;
  const [avatar, setAvatar] = useState(defaultAvatar);
  const [secret, setSecret] = useState(
    mode === "edit"
      ? props.access.secret
      : mode === "reply"
        ? Boolean(props.defaultSecret)
        : false,
  );
  const [body, setBody] = useState(mode === "edit" ? props.access.body : "");
  const [error, setError] = useState("");
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setError("");
    if (!body.trim()) return setError("댓글 내용을 입력해 주세요.");
    try {
      if (mode === "edit") {
        const { editToken } = props.access;
        if (editToken && editToken.expiresAt <= Date.now()) {
          props.reauthorize(form);
          return;
        }
        await submit({
          action: "edit",
          id: props.id,
          ...(editToken && { editToken }),
          secret,
          body,
        });
      } else {
        const data = new FormData(form);
        const nickname = admin
          ? siteConfig.author.nickname
          : String(data.get("nickname")).trim();
        if (!nickname) return setError("닉네임을 입력해 주세요.");
        const password = admin ? undefined : String(data.get("password"));
        if (
          !admin &&
          (!password || password.trim().length < PASSWORD_MIN_LENGTH)
        )
          return setError(
            `비밀번호는 공백 제외 ${PASSWORD_MIN_LENGTH}자 이상 입력해 주세요.`,
          );
        const website = admin ? "" : String(data.get("website") ?? "");
        const parentToken =
          props.mode === "reply" &&
          props.parentToken &&
          props.parentToken.expiresAt > Date.now()
            ? props.parentToken
            : undefined;
        await submit({
          action: "create",
          nickname,
          ...(password !== undefined && { password }),
          ...(parentToken && { parentToken }),
          ...(website && { website }),
          secret,
          body,
          avatar,
          parentId: mode === "reply" ? props.id : null,
        });
      }
      if (props.mode === "create") {
        setBody("");
        setSecret(false);
        form.reset();
      } else props.close();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "잠시 문제가 생겼어요. 다시 시도해 주세요.",
      );
    }
  }

  return (
    <form
      aria-label={formLabel[mode]}
      onSubmit={send}
      className={mode === "edit" ? styles.editForm : styles.form}
    >
      <fieldset disabled={busy} className="min-w-0">
        {mode !== "edit" && (
          <div
            className={`${styles.identity} ${admin ? styles.identityAdmin : ""}`.trim()}
          >
            {admin ? (
              <>
                <span className={styles.adminProfile}>
                  <Image
                    src={siteConfig.author.avatar}
                    alt=""
                    width={52}
                    height={52}
                    className={styles.adminAvatar}
                  />
                </span>
                <span className={styles.adminNickname}>
                  {siteConfig.author.nickname}
                  <span className={styles.badge}>MASTER</span>
                </span>
              </>
            ) : (
              <>
                <AvatarButton avatar={avatar} onChange={setAvatar} />
                <input
                  name="nickname"
                  aria-label="닉네임"
                  placeholder={`닉네임 (최대 ${NICKNAME_MAX_LENGTH}자)`}
                  maxLength={NICKNAME_MAX_LENGTH}
                  autoComplete="nickname"
                  required
                />
                <input
                  type="password"
                  name="password"
                  aria-label="비밀번호"
                  placeholder={`비밀번호 (${PASSWORD_MIN_LENGTH}자 이상)`}
                  minLength={PASSWORD_MIN_LENGTH}
                  maxLength={PASSWORD_MAX_LENGTH}
                  autoComplete="new-password"
                  required
                />
                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className={styles.honeypot}
                />
              </>
            )}
          </div>
        )}
        <div className={styles.bodyField}>
          <textarea
            autoFocus={mode === "edit"}
            name="body"
            aria-label={mode === "reply" ? "답글 내용" : "댓글 내용"}
            placeholder={
              mode === "reply" ? "답글을 남겨 주세요." : "댓글을 남겨 주세요."
            }
            maxLength={COMMENT_BODY_MAX_LENGTH}
            required
            value={body}
            onChange={(event) => setBody(event.target.value)}
          />
          <span className="self-end pr-5 text-xs text-muted-foreground tabular-nums">
            {body.length} / {COMMENT_BODY_MAX_LENGTH.toLocaleString("en-US")}
          </span>
        </div>
        <div className={styles.formFooter}>
          <button
            type="button"
            className={styles.secretToggle}
            aria-pressed={secret}
            onClick={() => setSecret((value) => !value)}
          >
            {secret ? (
              <LockKeyhole aria-hidden size={16} strokeWidth={2.5} />
            ) : (
              <LockKeyholeOpen aria-hidden size={16} />
            )}
            비밀댓글
          </button>
          <div className={styles.formButtons}>
            {props.mode !== "create" && (
              <button
                type="button"
                className={styles.cancel}
                onClick={props.close}
              >
                취소
              </button>
            )}
            <button className={styles.primary}>등록</button>
          </div>
        </div>
        {error && (
          <Alert variant="destructive" className="mt-3">
            <AlertIcon />
            <AlertContent>
              <AlertTitle>{error}</AlertTitle>
            </AlertContent>
          </Alert>
        )}
      </fieldset>
    </form>
  );
}
