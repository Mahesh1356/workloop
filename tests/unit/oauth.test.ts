import { describe, expect, it } from "vitest";
import { parseClientMetadata, parseScopes, redirectMatches, validRedirectUri, OAuthError } from "@/lib/server/oauth";

describe("AI app sign-in helpers", () => {
  it("accepts https and loopback http return addresses only", () => {
    expect(validRedirectUri("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(validRedirectUri("https://chatgpt.com/connector_platform_oauth_redirect")).toBe(true);
    expect(validRedirectUri("http://localhost:3118/callback")).toBe(true);
    expect(validRedirectUri("http://127.0.0.1/callback")).toBe(true);
    expect(validRedirectUri("http://example.com/cb")).toBe(false);
    expect(validRedirectUri("https://a.example/cb#frag")).toBe(false);
    expect(validRedirectUri("javascript:alert(1)")).toBe(false);
    expect(validRedirectUri("not a url")).toBe(false);
  });

  it("matches return addresses exactly, but any port on loopback (Claude Code)", () => {
    const reg = ["http://localhost/callback", "http://127.0.0.1/callback", "https://claude.ai/api/mcp/auth_callback"];
    expect(redirectMatches(reg, "https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(redirectMatches(reg, "https://claude.ai/api/mcp/auth_callback/")).toBe(false);
    expect(redirectMatches(reg, "http://localhost:3118/callback")).toBe(true);
    expect(redirectMatches(reg, "http://127.0.0.1:54123/callback")).toBe(true);
    expect(redirectMatches(reg, "http://localhost:3118/other")).toBe(false);
    expect(redirectMatches(reg, "https://localhost:3118/callback")).toBe(false);
    expect(redirectMatches(["https://app.example/cb"], "https://app.example:8443/cb")).toBe(false);
  });

  it("reads scopes: read always, write by default, unknown ones ignored", () => {
    expect(parseScopes(undefined)).toEqual(["read", "write"]);
    expect(parseScopes("read")).toEqual(["read"]);
    expect(parseScopes("read write delete offline_access openid")).toEqual(["read", "write", "delete"]);
    expect(parseScopes("delete")).toEqual(["read", "delete"]);
  });

  it("checks a client ID metadata document", () => {
    const id = "https://claude.ai/oauth/claude-code-client-metadata";
    const ok = parseClientMetadata(id, { client_id: id, client_name: "Claude Code", client_uri: "https://claude.ai", redirect_uris: ["http://localhost/callback", "http://127.0.0.1/callback"], token_endpoint_auth_method: "none" });
    expect(ok).toMatchObject({ kind: "cimd", client_name: "Claude Code", token_endpoint_auth_method: "none" });
    expect(() => parseClientMetadata(id, { client_id: "https://other.example/x", redirect_uris: ["https://a.example/cb"] })).toThrow(OAuthError);
    expect(() => parseClientMetadata(id, { client_id: id, redirect_uris: ["http://evil.example/cb"] })).toThrow(OAuthError);
    expect(() => parseClientMetadata(id, { client_id: id, redirect_uris: ["https://a.example/cb"], token_endpoint_auth_method: "client_secret_basic" })).toThrow(OAuthError);
    // No name: the host stands in. Control characters are removed.
    expect(parseClientMetadata(id, { client_id: id, redirect_uris: ["https://a.example/cb"] }).client_name).toBe("claude.ai");
    expect(parseClientMetadata(id, { client_id: id, client_name: "Bad\u0000Name", redirect_uris: ["https://a.example/cb"] }).client_name).toBe("Bad Name");
  });
});
