import { describe, expect, it } from "vitest";
import { setSiteUrl, siteOrigin } from "@/lib/client/site-url";

describe("links people copy use the site address", () => {
  it("uses the workspace's address once it's known, without a trailing slash", () => {
    setSiteUrl("https://work.example.com/");
    expect(siteOrigin()).toBe("https://work.example.com");
  });
  it("falls back to the address the page is open on (none outside a browser)", () => {
    setSiteUrl(null);
    expect(siteOrigin()).toBe("");
  });
});
