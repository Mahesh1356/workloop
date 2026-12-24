import { describe, expect, it } from "vitest";
import { claudeCodeCommand, installLink } from "@/lib/shared/ai-apps";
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

describe("one-click setup links", () => {
  const url = "https://work.example.com/api/mcp";
  it("Grok Build (Cursor): name plus base64 of the server without its name, no token", () => {
    const link = new URL(installLink("cursor", url));
    expect(link.protocol).toBe("cursor:");
    expect(link.host).toBe("anysphere.cursor-deeplink");
    expect(link.pathname).toBe("/mcp/install");
    expect(link.searchParams.get("name")).toBe("workloop");
    expect(JSON.parse(atob(link.searchParams.get("config")!))).toEqual({ url });
  });
  it("VS Code: URL-encoded JSON with the name and an http server, no token", () => {
    const link = installLink("vscode", url);
    expect(link.startsWith("vscode:mcp/install?")).toBe(true);
    expect(JSON.parse(decodeURIComponent(link.slice("vscode:mcp/install?".length)))).toEqual({ name: "workloop", type: "http", url });
  });
  it("Claude Code: one command for all projects, no token", () => {
    expect(claudeCodeCommand(url)).toBe(`claude mcp add --transport http --scope user workloop ${url}`);
  });
  it("accepts the editors' own return addresses", () => {
    for (const u of ["cursor://anysphere.cursor-mcp/oauth/callback", "https://www.cursor.com/agents/mcp/oauth/callback", "http://localhost:8787/callback", "http://127.0.0.1:33418", "https://vscode.dev/redirect", "https://antigravity.google/oauth-callback"]) {
      expect(validRedirectUri(u)).toBe(true);
    }
    for (const u of ["javascript://x/%0aalert(1)", "data://x/y", "file:///etc/passwd", "vbscript://x"]) expect(validRedirectUri(u)).toBe(false);
  });
});
