import { comparePostSlugs, type PostSummary } from "@/domain/post";
import { resolvePostPublishedAt } from "@/lib/content";

const DEFAULT_RELATED_POST_LIMIT = 3;
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1_000;

const SCORING_RULES = {
  sameSeries: 6,
  sameCategoryBonus: 1.5,
  sharedTagBase: 2.5,
  sharedTagRarityBonus: 1.5,
  titleSimilarity: 2,
  recency: 1,
  recencyHalfLifeDays: 365,
} as const;

export type RelatedPostTarget = Pick<
  PostSummary,
  "slug" | "category" | "series" | "tags" | "title"
>;

type RelatedPostOptions = {
  limit?: number;
  now?: Date;
};

type PreparedCandidate = {
  post: PostSummary;
  tags: Set<string>;
};

type ScoringContext = {
  currentCategory: string;
  currentSeries: string;
  currentTags: Set<string>;
  currentTokens: Set<string>;
  tagDocumentFrequencies: Map<string, number>;
  totalDocuments: number;
  nowTimestamp: number;
};

type ScoredPost = {
  post: PostSummary;
  totalScore: number;
  publishedAtTimestamp: number | null;
};

function normalizeText(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase();
}

function toUniqueNormalizedSet(values: string[]): Set<string> {
  return new Set(values.map(normalizeText).filter(Boolean));
}

function tokenizeTitle(title: string): Set<string> {
  const tokens = normalizeText(title).match(/[\p{L}\p{N}]+/gu) ?? [];

  return new Set(tokens.filter((token) => token.length >= 2));
}

function countIntersection(left: Set<string>, right: Set<string>): number {
  let count = 0;

  for (const value of left) {
    if (right.has(value)) count += 1;
  }

  return count;
}

function buildTagDocumentFrequencies(
  tagSets: readonly Set<string>[],
): Map<string, number> {
  const frequencies = new Map<string, number>();

  for (const tags of tagSets) {
    for (const tag of tags) {
      frequencies.set(tag, (frequencies.get(tag) ?? 0) + 1);
    }
  }

  return frequencies;
}

function calculateTagRarity(
  documentFrequency: number,
  totalDocuments: number,
): number {
  if (totalDocuments <= 1 || documentFrequency <= 0) return 0;

  const clampedFrequency = Math.min(documentFrequency, totalDocuments);
  return Math.log(totalDocuments / clampedFrequency) / Math.log(totalDocuments);
}

function calculateSharedTagScore(
  currentTags: Set<string>,
  candidateTags: Set<string>,
  tagDocumentFrequencies: Map<string, number>,
  totalDocuments: number,
): number {
  let score = 0;

  for (const tag of currentTags) {
    if (!candidateTags.has(tag)) continue;

    const rarity = calculateTagRarity(
      tagDocumentFrequencies.get(tag) ?? totalDocuments,
      totalDocuments,
    );
    score +=
      SCORING_RULES.sharedTagBase + SCORING_RULES.sharedTagRarityBonus * rarity;
  }

  return score;
}

function calculateTitleSimilarity(
  currentTokens: Set<string>,
  candidateTitle: string,
): number {
  const candidateTokens = tokenizeTitle(candidateTitle);
  const intersectionSize = countIntersection(currentTokens, candidateTokens);

  if (intersectionSize === 0) return 0;

  const unionSize =
    currentTokens.size + candidateTokens.size - intersectionSize;
  return intersectionSize / unionSize;
}

function parseTimestamp(value: string): number | null {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function calculateRecencyScore(
  publishedAtTimestamp: number | null,
  nowTimestamp: number,
): number {
  if (publishedAtTimestamp === null || !Number.isFinite(nowTimestamp)) return 0;

  const ageInDays = Math.max(
    0,
    (nowTimestamp - publishedAtTimestamp) / MILLISECONDS_PER_DAY,
  );
  const decay = 1 + ageInDays / SCORING_RULES.recencyHalfLifeDays;

  return SCORING_RULES.recency / decay;
}

function compareTimestampsDescending(
  left: number | null,
  right: number | null,
): number {
  if (left === right) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return right - left;
}

function compareScoredPosts(left: ScoredPost, right: ScoredPost): number {
  const scoreDifference = right.totalScore - left.totalScore;
  if (scoreDifference !== 0) return scoreDifference;

  const dateDifference = compareTimestampsDescending(
    left.publishedAtTimestamp,
    right.publishedAtTimestamp,
  );
  if (dateDifference !== 0) return dateDifference;

  return comparePostSlugs(left.post.slug, right.post.slug);
}

function normalizeLimit(limit: number): number {
  if (!Number.isFinite(limit) || limit <= 0) return 0;
  return Math.floor(limit);
}

function prepareCandidates(
  posts: PostSummary[],
  currentSlug: string,
): PreparedCandidate[] {
  const seenPostSlugs = new Set<string>();
  const candidates: PreparedCandidate[] = [];

  for (const post of posts) {
    if (
      !post.published ||
      post.slug === currentSlug ||
      seenPostSlugs.has(post.slug)
    ) {
      continue;
    }

    seenPostSlugs.add(post.slug);
    candidates.push({
      post,
      tags: toUniqueNormalizedSet(post.tags),
    });
  }

  return candidates;
}

function scoreCandidate(
  candidate: PreparedCandidate,
  context: ScoringContext,
): ScoredPost | null {
  const { post, tags } = candidate;
  const hasSameCategory =
    context.currentCategory.length > 0 &&
    context.currentCategory === normalizeText(post.category.slug);
  const hasSameSeries =
    hasSameCategory &&
    context.currentSeries.length > 0 &&
    context.currentSeries === normalizeText(post.series ?? "");

  const directRelevanceScore =
    (hasSameSeries ? SCORING_RULES.sameSeries : 0) +
    calculateSharedTagScore(
      context.currentTags,
      tags,
      context.tagDocumentFrequencies,
      context.totalDocuments,
    ) +
    calculateTitleSimilarity(context.currentTokens, post.title) *
      SCORING_RULES.titleSimilarity;

  if (directRelevanceScore <= 0) return null;

  const relevanceScore =
    directRelevanceScore +
    (hasSameCategory ? SCORING_RULES.sameCategoryBonus : 0);

  const publishedAtTimestamp = parseTimestamp(resolvePostPublishedAt(post));
  const recencyScore = calculateRecencyScore(
    publishedAtTimestamp,
    context.nowTimestamp,
  );

  return {
    post,
    totalScore: relevanceScore + recencyScore,
    publishedAtTimestamp,
  };
}

export function rankRelatedPosts(
  posts: PostSummary[],
  current: RelatedPostTarget,
  {
    limit = DEFAULT_RELATED_POST_LIMIT,
    now = new Date(),
  }: RelatedPostOptions = {},
): PostSummary[] {
  const normalizedLimit = normalizeLimit(limit);
  if (normalizedLimit === 0) return [];

  const candidates = prepareCandidates(posts, current.slug);
  if (candidates.length === 0) return [];

  const currentTags = toUniqueNormalizedSet(current.tags);
  const context: ScoringContext = {
    currentCategory: normalizeText(current.category.slug),
    currentSeries: normalizeText(current.series ?? ""),
    currentTags,
    currentTokens: tokenizeTitle(current.title),
    tagDocumentFrequencies: buildTagDocumentFrequencies([
      currentTags,
      ...candidates.map((candidate) => candidate.tags),
    ]),
    totalDocuments: candidates.length + 1,
    nowTimestamp: now.getTime(),
  };

  return candidates
    .map((candidate) => scoreCandidate(candidate, context))
    .filter((scored): scored is ScoredPost => scored !== null)
    .sort(compareScoredPosts)
    .slice(0, normalizedLimit)
    .map(({ post }) => post);
}
