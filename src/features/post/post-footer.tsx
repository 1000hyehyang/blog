import type { PostSummary } from "@/domain/post";
import { routes } from "@/lib/routes";
import { absoluteUrl } from "@/lib/seo";
import { cn } from "@/lib/utils";
import { PostShare } from "./post-share";
import { PostTags } from "./post-tags";

type PostFooterProps = {
  post: Pick<PostSummary, "tags" | "title" | "id">;
  loading?: boolean;
};

export function PostFooter({ post, loading = false }: PostFooterProps) {
  return (
    <footer className="mt-8 flex flex-col gap-8 md:flex-row md:items-start">
      <PostTags tags={post.tags} loading={loading} />
      <div
        className={cn("shrink-0 md:ml-auto", post.tags.length > 0 && "md:mt-5")}
      >
        {loading ? (
          <div className="flex justify-center gap-2">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="m-1 size-9 rounded-full bg-muted" />
            ))}
          </div>
        ) : (
          <PostShare
            title={post.title}
            url={absoluteUrl(routes.post(post.id))}
          />
        )}
      </div>
    </footer>
  );
}
