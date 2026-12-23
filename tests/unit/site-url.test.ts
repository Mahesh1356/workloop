import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let saved: string | null = null;
vi.mock("@/lib/server/supabase", () => ({
  createServiceClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { site_url: saved } }) }) }) }),
  }),
}));

import { appUrl, clearSiteUrlCache, requestOrigin, siteInfo, toSiteOrigin } from "@/lib/server/app-url";

describe("where links point", () => {
  beforeEach(() => {
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    saved = null;
    clearSiteUrlCache();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("uses APP_URL first", async () => {
    vi.stubEnv("APP_URL", "https://work.example.com/");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "workloop.vercel.app");
    saved = "https://old.example.com";
    expect(await siteInfo()).toEqual({ url: "https://work.example.com", source: "env" });
  });

  it("on Vercel, uses the production domain, which follows a custom domain", async () => {
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "work.example.com");
    saved = "https://workloop-abc.vercel.app";
    expect(await siteInfo()).toEqual({ url: "https://work.example.com", source: "vercel" });
  });

  it("when self-hosted, uses the address saved at setup", async () => {
    saved = "https://pm.example.org";
    expect(await appUrl()).toBe("https://pm.example.org");
    expect((await siteInfo()).source).toBe("saved");
  });

  it("has none when nothing is set, so callers use the request's address", async () => {
    expect(await siteInfo()).toEqual({ url: undefined, source: "none" });
  });

  it("keeps only the origin of a typed address", () => {
    expect(toSiteOrigin("https://work.example.com/some/page")).toBe("https://work.example.com");
    expect(toSiteOrigin("work.example.com")).toBe("https://work.example.com");
    expect(toSiteOrigin("javascript:alert(1)")).toBeUndefined();
    expect(toSiteOrigin("")).toBeUndefined();
  });

  it("reads the request's address from the proxy headers", () => {
    const req = new Request("http://internal:3000/api/v1/me", { headers: { "x-forwarded-host": "work.example.com", "x-forwarded-proto": "https" } });
    expect(requestOrigin(req)).toBe("https://work.example.com");
  });
});
