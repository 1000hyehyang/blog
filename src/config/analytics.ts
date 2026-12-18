const GA4_MEASUREMENT_ID_PATTERN = /^G-[A-Z0-9]+$/;

export function getGaMeasurementId(
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  if (
    env.NODE_ENV !== "production" ||
    env.VERCEL_ENV !== "production" ||
    env.BLOG_E2E === "1"
  ) {
    return null;
  }

  const measurementId = env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim();
  if (!measurementId || !GA4_MEASUREMENT_ID_PATTERN.test(measurementId)) {
    return null;
  }

  return measurementId;
}
