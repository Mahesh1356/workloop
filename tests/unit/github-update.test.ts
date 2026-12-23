import { afterEach, describe, expect, it, vi } from "vitest";
import { detectRepo, isRepo } from "@/lib/server/github-update";

describe("finding the admin's own Workloop repository", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses WORKLOOP_DEPLOY_REPO first", () => {
    vi.stubEnv("WORKLOOP_DEPLOY_REPO", "acme/workloop");
    vi.stubEnv("VERCEL_GIT_REPO_OWNER", "other");
    vi.stubEnv("VERCEL_GIT_REPO_SLUG", "copy");
    expect(detectRepo()).toBe("acme/workloop");
  });

  it("otherwise takes what Vercel deployed from on GitHub", () => {
    vi.stubEnv("WORKLOOP_DEPLOY_REPO", "");
    vi.stubEnv("VERCEL_GIT_PROVIDER", "github");
    vi.stubEnv("VERCEL_GIT_REPO_OWNER", "mahesh");
    vi.stubEnv("VERCEL_GIT_REPO_SLUG", "workloop-copy");
    expect(detectRepo()).toBe("mahesh/workloop-copy");
  });

  it("finds none for a GitLab deploy or nothing set", () => {
    vi.stubEnv("WORKLOOP_DEPLOY_REPO", "");
    vi.stubEnv("VERCEL_GIT_PROVIDER", "gitlab");
    vi.stubEnv("VERCEL_GIT_REPO_OWNER", "x");
    vi.stubEnv("VERCEL_GIT_REPO_SLUG", "y");
    expect(detectRepo()).toBeNull();
  });

  it("accepts only owner/name", () => {
    expect(isRepo("acme/workloop")).toBe(true);
    expect(isRepo("acme/work loop")).toBe(false);
    expect(isRepo("../etc")).toBe(false);
    expect(isRepo("acme/workloop/actions")).toBe(false);
  });
});
