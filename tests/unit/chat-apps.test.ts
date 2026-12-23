import { afterEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { verifySlack, slackManifest, ticketModal } from "@/lib/server/chat-apps/slack";
import { verifyIntercom, parseNoteCommand, noteText } from "@/lib/server/chat-apps/intercom";
import { verifyTeams, allowedServiceUrl, commandText, teamsManifest, type Activity } from "@/lib/server/chat-apps/teams";
import { parseTicketRef } from "@/lib/server/chat-apps/act-as";
import { zip } from "@/lib/server/zip";

describe("Slack request signatures (docs.slack.dev example)", () => {
  // The worked example from Slack's "Verifying requests from Slack" page.
  const secret = "8f742231b10e8888abcd99yyyzzz85a5";
  const ts = "1531420618";
  const body =
    "token=xyzz0WbapA4vBCDEFasx0q6G&team_id=T1DC2JH3J&team_domain=testteamnow&channel_id=G8PSS9T3V&channel_name=foobar&user_id=U2CERLKJA&user_name=roadrunner&command=%2Fwebhook-collect&text=&response_url=https%3A%2F%2Fhooks.slack.com%2Fcommands%2FT1DC2JH3J%2F397700885554%2F96rGlfmibIGlgcZRskXaIFfN&trigger_id=398738663015.47445629121.803a0bc887a14d10d2c447fce8b6703c";
  const now = Number(ts) * 1000;
  it("accepts Slack's own example", () => {
    expect(verifySlack(secret, body, ts, "v0=a2114d57b48eac39b9ad189dd8316235a7b4a8d21a10bd27519666489c69b503", now)).toBe(true);
  });
  it("refuses a changed body, an old timestamp or a missing secret", () => {
    const sig = `v0=${createHmac("sha256", secret).update(`v0:${ts}:${body}`).digest("hex")}`;
    expect(verifySlack(secret, `${body}x`, ts, sig, now)).toBe(false);
    expect(verifySlack(secret, body, ts, sig, now + 6 * 60_000)).toBe(false);
    expect(verifySlack(undefined, body, ts, sig, now)).toBe(false);
  });
  it("builds a manifest with the command, shortcuts, unfurl domain and scopes", () => {
    const m = slackManifest("https://work.example.com/api/v1/integrations/slack", "work.example.com");
    expect(m.features.slash_commands[0]).toMatchObject({ command: "/workloop", url: "https://work.example.com/api/v1/integrations/slack" });
    expect(m.features.shortcuts.map((s) => s.type)).toEqual(["message", "global"]);
    expect(m.features.unfurl_domains).toEqual(["work.example.com"]);
    expect(m.oauth_config.scopes.bot).toEqual(expect.arrayContaining(["commands", "chat:write", "links:read", "links:write", "users:read.email"]));
    expect(m.settings.event_subscriptions.bot_events).toEqual(["link_shared"]);
    expect(ticketModal({ meta: { a: 1 } }).private_metadata).toBe('{"a":1}');
  });
});

describe("Intercom", () => {
  it("checks X-Hub-Signature as sha1 HMAC of the raw body with the client secret", () => {
    const raw = '{"type":"notification_event","topic":"ping"}';
    const sig = `sha1=${createHmac("sha1", "cs").update(raw).digest("hex")}`;
    expect(verifyIntercom("cs", raw, sig)).toBe(true);
    expect(verifyIntercom("cs", `${raw} `, sig)).toBe(false);
    expect(verifyIntercom("other", raw, sig)).toBe(false);
    expect(verifyIntercom("cs", raw, null)).toBe(false);
  });
  it("reads note commands", () => {
    expect(parseNoteCommand(noteText("<p>workloop new WL Checkout fails</p>"))).toEqual({ kind: "new", project: "WL", title: "Checkout fails" });
    expect(parseNoteCommand("Workloop new Checkout fails")).toEqual({ kind: "new", project: null, title: "Checkout fails" });
    expect(parseNoteCommand("workloop new")).toEqual({ kind: "new", project: null, title: "" });
    expect(parseNoteCommand("workloop link WL-12")).toEqual({ kind: "link", ref: "WL-12" });
    expect(parseNoteCommand("Customer says workloop new is cool")).toBeNull();
  });
});

describe("ticket references", () => {
  it("reads keys and Workloop links", () => {
    expect(parseTicketRef("https://w.example.com/p/WL/items/12")).toEqual({ key: "WL", number: 12 });
    expect(parseTicketRef("see WL-7 please")).toEqual({ key: "WL", number: 7 });
    expect(parseTicketRef("nothing here")).toBeNull();
  });
});

describe("Teams bot tokens", () => {
  const appId = "11111111-2222-3333-4444-555555555555";
  const serviceUrl = "https://smba.trafficmanager.net/amer/";
  afterEach(() => vi.unstubAllGlobals());

  async function setup(endorsements = ["msteams"]) {
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const jwk = { ...(await exportJWK(publicKey)), kid: `k${Math.random()}`, use: "sig", endorsements };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (String(url).includes("openidconfiguration")) return Response.json({ jwks_uri: "https://login.botframework.com/v1/.well-known/keys" });
      return Response.json({ keys: [jwk] });
    }));
    const sign = (claims: Record<string, unknown>, o: { iss?: string; aud?: string } = {}) =>
      new SignJWT({ serviceUrl, ...claims })
        .setProtectedHeader({ alg: "RS256", kid: jwk.kid })
        .setIssuer(o.iss ?? "https://api.botframework.com")
        .setAudience(o.aud ?? appId)
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);
    return { sign };
  }
  const activity: Activity = { type: "message", channelId: "msteams", serviceUrl, conversation: { id: "c", tenantId: "t1" }, from: { id: "u" } };

  it("accepts a token signed by an endorsed Bot Framework key for this bot", async () => {
    const { sign } = await setup();
    await expect(verifyTeams(`Bearer ${await sign({})}`, activity, appId, "t1")).resolves.toBeUndefined();
  });
  it("refuses wrong audience, issuer, serviceUrl, tenant, endorsement or no token", async () => {
    const { sign } = await setup();
    await expect(verifyTeams(`Bearer ${await sign({}, { aud: "someone-else" })}`, activity, appId)).rejects.toThrow();
    await expect(verifyTeams(`Bearer ${await sign({}, { iss: "https://evil.example.com" })}`, activity, appId)).rejects.toThrow();
    await expect(verifyTeams(`Bearer ${await sign({ serviceUrl: "https://smba.trafficmanager.net/emea/" })}`, activity, appId)).rejects.toThrow(/serviceUrl/);
    await expect(verifyTeams(`Bearer ${await sign({})}`, activity, appId, "other-tenant")).rejects.toThrow(/organization/);
    await expect(verifyTeams(null, activity, appId)).rejects.toThrow();
    const other = await setup(["skype"]);
    await expect(verifyTeams(`Bearer ${await other.sign({})}`, activity, appId)).rejects.toThrow(/endorsed/);
  });
  it("only talks to Microsoft's connector hosts", () => {
    expect(allowedServiceUrl("https://smba.trafficmanager.net/amer/")).toBe(true);
    expect(allowedServiceUrl("https://evil.trafficmanager.net/")).toBe(false);
    expect(allowedServiceUrl("http://smba.trafficmanager.net/")).toBe(false);
    expect(allowedServiceUrl("https://example.com/")).toBe(false);
  });
  it("strips the bot mention from commands", () => {
    expect(commandText({ type: "message", text: "<at>Workloop</at> create WL Fix&nbsp;login" })).toBe("create WL Fix login");
  });
  it("packages a valid Teams app zip", () => {
    const m = teamsManifest(appId, "https://work.example.com", "WL");
    expect(m.bots[0].botId).toBe(appId);
    expect(m.composeExtensions[0].commands[0]).toMatchObject({ id: "createTicket", type: "action", context: ["message"] });
    expect(m.composeExtensions[0].messageHandlers[0].value.domains).toEqual(["work.example.com"]);
    const dir = mkdtempSync(join(tmpdir(), "wlzip-"));
    const file = join(dir, "app.zip");
    writeFileSync(file, zip([{ name: "manifest.json", data: JSON.stringify(m) }, { name: "color.png", data: new Uint8Array([1, 2, 3]) }]));
    const out = execFileSync("python3", ["-I", "-c", "import sys,zipfile,json;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(json.loads(z.read('manifest.json'))['id'], len(z.read('color.png')))", file]).toString().trim();
    expect(out).toBe(`${appId} 3`);
  });
});
