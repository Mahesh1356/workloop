import { NextResponse, after, connection, type NextRequest } from "next/server";
import { appUrl } from "@/lib/server/app-url";
import { resolveBearer, McpAuthError, type McpAuth } from "@/lib/server/mcp-auth";
import { mcpChallenge, resourceFor, OAUTH_CORS } from "@/lib/server/oauth";
import { callTool, listTools, ToolError } from "@/lib/server/mcp-tools";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { ApiError } from "@/lib/api/errors";
import { readJsonBody } from "@/lib/api/body";
import { createServiceClient } from "@/lib/server/supabase";
import { missingEnv } from "@/lib/server/env";
import { countAiRequest } from "@/lib/server/usage/ai";
import pkg from "../../../../package.json";

/**
 * Workloop's AI connection: a Model Context Protocol server over Streamable
 * HTTP, stateless, JSON answers only (no event stream). An AI app sends a
 * personal access token, or the token it got by signing in with Workloop
 * (OAuth, see src/lib/server/oauth.ts), and acts as that person. A request
 * without a valid token gets a 401 that points to the sign-in.
 */

const SUPPORTED = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

type Msg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

const INSTRUCTIONS =
  "Workloop is a project tracker with tickets (keys like WL-12), projects, sprints and docs. " +
  "Use search or list_projects first to find keys. You act as the person who made the access token and can see only what they can see.";

/**
 * Workloop's logo and site for apps that show a server's icon (MCP 2025-11-25,
 * serverInfo.icons). The files are on this site's own address, as the spec asks
 * apps to check, and are plain https links rather than inline data.
 */
function brandInfo(origin: string) {
  return {
    websiteUrl: origin,
    icons: [
      { src: `${origin}/icon.svg`, mimeType: "image/svg+xml", sizes: ["any"] },
      { src: `${origin}/icon-192.png`, mimeType: "image/png", sizes: ["192x192"] },
      { src: `${origin}/icon-512.png`, mimeType: "image/png", sizes: ["512x512"] },
    ],
  };
}

function rpcError(id: Msg["id"], code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

async function handle(msg: Msg, auth: McpAuth, origin: string, site: string) {
  const id = msg.id;
  switch (msg.method) {
    case "initialize": {
      const asked = String(msg.params?.protocolVersion ?? "");
      const version = SUPPORTED.includes(asked) ? asked : SUPPORTED[0];
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: version,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "workloop", title: "Workloop", version: pkg.version, ...(version === "2025-11-25" ? brandInfo(site) : {}) },
          instructions: INSTRUCTIONS,
        },
      };
    }
    case "ping":
      return { jsonrpc: "2.0", id, result: {} };
    case "tools/list":
      return { jsonrpc: "2.0", id, result: { tools: listTools(auth) } };
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      try {
        await checkRateLimit(createServiceClient(), "mcp", auth.tokenId);
        const out = await callTool(auth, origin, name, msg.params?.arguments);
        return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], structuredContent: Array.isArray(out) ? { items: out } : (out as object) } };
      } catch (e) {
        const message = e instanceof ToolError || e instanceof ApiError ? e.message : "Something went wrong running this tool";
        if (!(e instanceof ToolError) && !(e instanceof ApiError)) console.error("[mcp] tool failed", name, e);
        return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: message }], isError: true } };
      }
    }
    default:
      return rpcError(id, -32601, `Method not found: ${msg.method}`);
  }
}

export async function POST(req: NextRequest) {
  await connection();
  if (missingEnv().length) return NextResponse.json(rpcError(null, -32000, "Workloop is not configured yet"), { status: 503 });

  let auth: McpAuth;
  try {
    auth = await resolveBearer(req.headers.get("authorization"), resourceFor(req));
  } catch (e) {
    const status = e instanceof McpAuthError ? e.status : 500;
    const message = e instanceof Error ? e.message : "Not allowed";
    const sent = !!req.headers.get("authorization");
    return NextResponse.json(rpcError(null, -32001, message), {
      status,
      headers: status === 401 ? { "WWW-Authenticate": mcpChallenge(req, sent ? "invalid_token" : undefined), ...OAUTH_CORS, "Access-Control-Expose-Headers": "WWW-Authenticate" } : undefined,
    });
  }

  let body: unknown;
  try {
    body = await readJsonBody(req, 1_000_000);
  } catch (e) {
    const tooLarge = e instanceof ApiError && e.code === "payload_too_large";
    return NextResponse.json(rpcError(null, -32700, tooLarge ? "Request is too large" : "Body must be JSON-RPC"), { status: tooLarge ? 413 : 400 });
  }
  const batch = Array.isArray(body);
  const msgs = (batch ? body : [body]) as Msg[];
  if (!msgs.length || msgs.length > 20) return NextResponse.json(rpcError(null, -32600, "Send 1 to 20 messages"), { status: 400 });

  const origin = req.nextUrl.origin;
  // The site address (a custom domain, when there is one) for the links AI apps show; tools call back on this request's own address.
  const site = (await appUrl()) ?? origin;
  const answers = [];
  for (const m of msgs) {
    if (!m || typeof m !== "object" || m.jsonrpc !== "2.0" || typeof m.method !== "string") {
      answers.push(rpcError(m?.id, -32600, "Invalid request"));
      continue;
    }
    if (m.id === undefined || m.id === null) continue; // notifications (e.g. notifications/initialized) get no answer
    answers.push(await handle(m, auth, origin, site));
  }
  // Usage statistics (WL-55): which AI app, which tools. Counts only, after the work is done.
  const tools = msgs.filter((m) => m?.method === "tools/call").map((m) => String(m.params?.name ?? ""));
  after(() => countAiRequest(auth, tools)); // after the answer: never slows or fails the AI
  if (!answers.length) return new Response(null, { status: 202 });
  return NextResponse.json(batch ? answers : answers[0], { headers: { "Cache-Control": "no-store" } });
}

/** No server-to-client stream: this server only answers requests. */
export function GET() {
  return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
}
export function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
