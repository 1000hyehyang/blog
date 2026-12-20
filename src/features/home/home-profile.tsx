import Image from "next/image";
import type { ReactNode } from "react";

import { getHomeSectionEnterProps } from "./home-motion";

const AVATAR_SIZE_PX = 80;
const AVATAR_IMAGE_SIZES = "(max-width: 639px) 64px, 80px";
const PROFILE_HEADING_ID = "home-profile-title";

export type HomeProfileProps = {
  name: string;
  handle: string;
  avatar: string;
  hoverAvatar?: string;
  bio: string;
  postCount: number;
  enterDelayMs?: number;
};

type HomeProfileFrameProps = {
  children: ReactNode;
  ariaHidden?: boolean;
  ariaLabelledBy?: string;
  enterDelayMs?: number;
};

function HomeProfileFrame({
  children,
  ariaHidden,
  ariaLabelledBy,
  enterDelayMs,
}: HomeProfileFrameProps) {
  return (
    <section
      aria-hidden={ariaHidden}
      aria-labelledby={ariaLabelledBy}
      {...getHomeSectionEnterProps(enterDelayMs)}
      className="mt-8 sm:mt-10"
    >
      <div className="flex items-center gap-4 sm:gap-5">{children}</div>
    </section>
  );
}

function ProfileAvatar({
  name,
  avatar,
  hoverAvatar,
}: Pick<HomeProfileProps, "name" | "avatar" | "hoverAvatar">) {
  return (
    <div className="group relative size-16 shrink-0 overflow-hidden rounded-[var(--radius-lg)] bg-muted sm:size-20">
      <Image
        src={avatar}
        alt={`${name} 프로필 사진`}
        width={AVATAR_SIZE_PX}
        height={AVATAR_SIZE_PX}
        loading="eager"
        sizes={AVATAR_IMAGE_SIZES}
        className="size-full object-cover"
      />
      {hoverAvatar && (
        <Image
          src={hoverAvatar}
          alt=""
          aria-hidden="true"
          width={AVATAR_SIZE_PX}
          height={AVATAR_SIZE_PX}
          loading="lazy"
          fetchPriority="low"
          sizes={AVATAR_IMAGE_SIZES}
          className="pointer-events-none absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-500 ease-out group-hover:opacity-100"
        />
      )}
    </div>
  );
}

export function HomeProfile({
  name,
  handle,
  avatar,
  hoverAvatar,
  bio,
  postCount,
  enterDelayMs,
}: HomeProfileProps) {
  const formattedPostCount = postCount.toLocaleString("ko-KR");

  return (
    <HomeProfileFrame
      ariaLabelledBy={PROFILE_HEADING_ID}
      enterDelayMs={enterDelayMs}
    >
      <ProfileAvatar name={name} avatar={avatar} hoverAvatar={hoverAvatar} />

      <div className="min-w-0 flex-1 space-y-1">
        <h2
          id={PROFILE_HEADING_ID}
          className="truncate text-xl font-semibold leading-tight tracking-tight text-foreground sm:text-2xl"
        >
          {name}
        </h2>

        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm leading-6 text-muted-foreground">
          <span className="font-medium text-foreground">{handle}</span>
          <span aria-hidden="true" className="text-subtle-foreground">
            ·
          </span>
          <span className="tabular-nums">포스트 {formattedPostCount}개</span>
        </p>

        <p className="truncate text-sm leading-6 text-muted-foreground">
          {bio}
        </p>
      </div>
    </HomeProfileFrame>
  );
}

export function HomeProfileSkeleton() {
  return (
    <HomeProfileFrame ariaHidden>
      <div className="size-16 shrink-0 rounded-[var(--radius-lg)] bg-muted sm:size-20" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="h-6 w-24 rounded bg-muted sm:h-7" />
        <div className="h-4 w-44 max-w-full rounded bg-muted" />
        <div className="h-4 w-64 max-w-full rounded bg-muted" />
      </div>
    </HomeProfileFrame>
  );
}
