"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  startTransition,
  useContext,
  useOptimistic,
  type ReactNode,
} from "react";

import type { PostPreview } from "@/domain/post";
import { routes } from "@/lib/routes";
import { PostDetailSkeleton } from "./post-detail-skeleton";

const PostNavigationContext = createContext<
  ((post: PostPreview) => void) | null
>(null);

export function PostNavigation({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pendingPost, setPendingPost] = useOptimistic<PostPreview | null>(null);

  function openPost(post: PostPreview) {
    window.scrollTo({ top: 0, behavior: "instant" });
    startTransition(() => {
      setPendingPost(post);
      router.push(routes.post(post.id));
    });
  }

  return (
    <PostNavigationContext value={openPost}>
      {pendingPost ? <PostDetailSkeleton post={pendingPost} /> : children}
    </PostNavigationContext>
  );
}

export function PostLink({
  post,
  ...props
}: {
  post: PostPreview;
  className: string;
  children: ReactNode;
  "aria-label"?: string;
}) {
  const openPost = useContext(PostNavigationContext);
  return (
    <Link
      {...props}
      href={routes.post(post.id)}
      onNavigate={(event) => {
        if (!openPost) return;
        event.preventDefault();
        openPost(post);
      }}
    />
  );
}
