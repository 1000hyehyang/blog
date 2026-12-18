import { describe, expect, it } from "vitest";

import { getGaMeasurementId } from "./analytics";

const productionEnv = {
  NODE_ENV: "production",
  VERCEL_ENV: "production",
  NEXT_PUBLIC_GA_MEASUREMENT_ID: "G-ABC123XYZ",
} as NodeJS.ProcessEnv;

describe("getGaMeasurementId", () => {
  it("returns the trimmed measurement ID only in Vercel production", () => {
    expect(
      getGaMeasurementId({
        ...productionEnv,
        NEXT_PUBLIC_GA_MEASUREMENT_ID: "  G-ABC123XYZ  ",
      }),
    ).toBe("G-ABC123XYZ");
  });

  it("disables analytics outside production environments", () => {
    expect(
      getGaMeasurementId({ ...productionEnv, NODE_ENV: "development" }),
    ).toBeNull();
    expect(
      getGaMeasurementId({ ...productionEnv, NODE_ENV: "test" }),
    ).toBeNull();
    expect(
      getGaMeasurementId({ ...productionEnv, VERCEL_ENV: "preview" }),
    ).toBeNull();
    expect(
      getGaMeasurementId({ ...productionEnv, VERCEL_ENV: "development" }),
    ).toBeNull();
    expect(
      getGaMeasurementId({ ...productionEnv, VERCEL_ENV: undefined }),
    ).toBeNull();
    expect(getGaMeasurementId({ ...productionEnv, BLOG_E2E: "1" })).toBeNull();
  });

  it("disables analytics when the measurement ID is missing or invalid", () => {
    expect(
      getGaMeasurementId({
        ...productionEnv,
        NEXT_PUBLIC_GA_MEASUREMENT_ID: undefined,
      }),
    ).toBeNull();
    expect(
      getGaMeasurementId({
        ...productionEnv,
        NEXT_PUBLIC_GA_MEASUREMENT_ID: "   ",
      }),
    ).toBeNull();
    expect(
      getGaMeasurementId({
        ...productionEnv,
        NEXT_PUBLIC_GA_MEASUREMENT_ID: "UA-123456-1",
      }),
    ).toBeNull();
    expect(
      getGaMeasurementId({
        ...productionEnv,
        NEXT_PUBLIC_GA_MEASUREMENT_ID: "G-invalid_id",
      }),
    ).toBeNull();
  });
});
