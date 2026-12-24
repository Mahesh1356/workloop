import { NextResponse, connection, type NextRequest } from "next/server";
import { resolveBearer, McpAuthError, type McpAuth } from "@/lib/server/mcp-auth";
import { mcpChallenge, resourceFor, OAUTH_CORS } from "@/lib/server/oauth";
import { callTool, listTools, ToolError } from "@/lib/server/mcp-tools";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { ApiError } from "@/lib/api/errors";
import { createServiceClient } from "@/lib/server/supabase";
import { missingEnv } from "@/lib/server/env";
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

function rpcError(id: Msg["id"], code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

async function handle(msg: Msg, auth: McpAuth, origin: string) {
  const id = msg.id;
  switch (msg.method) {
    case "initialize": {
      const asked = String(msg.params?.protocolVersion ?? "");
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "workloop", title: "Workloop", version: pkg.version },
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
    body = await req.json();
  } catch {
    return NextResponse.json(rpcError(null, -32700, "Body must be JSON-RPC"), { status: 400 });
  }
  const batch = Array.isArray(body);
  const msgs = (batch ? body : [body]) as Msg[];
  if (!msgs.length || msgs.length > 20) return NextResponse.json(rpcError(null, -32600, "Send 1 to 20 messages"), { status: 400 });

  const origin = req.nextUrl.origin;
  const answers = [];
  for (const m of msgs) {
    if (!m || typeof m !== "object" || m.jsonrpc !== "2.0" || typeof m.method !== "string") {
      answers.push(rpcError(m?.id, -32600, "Invalid request"));
      continue;
    }
    if (m.id === undefined || m.id === null) continue; // notifications (e.g. notifications/initialized) get no answer
    answers.push(await handle(m, auth, origin));
  }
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
