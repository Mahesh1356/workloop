import { createHash, randomBytes } from "node:crypto";
import { test, expect, createUser, signIn, api, createProjectViaApi, clearSignInLimits, fillSignInForm, BASE_URL } from "./fixtures";

/**
 * "Sign in with Workloop" from an AI app's side: the app sends the browser to
 * /oauth/authorize, the person signs in, reviews what the app may do, allows it
 * and lands back at the app with a code. Then the app shows in Profile and on
 * the Integrations tab, which lists every supported app.
 */

const CALLBACK = "https://app.example.test/oauth/callback";

test("an AI app signs in with Workloop: sign-in, consent, back to the app, then listed in Profile", async ({ page, browser }) => {
  const adminUser = await createUser("admin", "oauth-admin");
  const member = await createUser("member", "oauth-member");

  // An admin turns the AI connection on.
  await signIn(page, adminUser);
  const s = await api(page).get<{ settings: { version: number; mcp_enabled: boolean } }>("/admin/mcp");
  if (!s.settings.mcp_enabled) await api(page).patch("/admin/mcp", { version: s.settings.version, mcp_enabled: true });

  // The app registers itself and sends the person's browser to Workloop.
  const reg = await page.request.post("/api/oauth/register", { data: { client_name: "Claude", redirect_uris: [CALLBACK], token_endpoint_auth_method: "none" } });
  const { client_id } = await reg.json();
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const q = new URLSearchParams({ response_type: "code", client_id, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: "S256", scope: "read write delete", state: "xyz", resource: `${BASE_URL}/api/mcp` });

  const ctx = await browser.newContext();
  const mp = await ctx.newPage();
  await mp.route("https://app.example.test/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<p>Back in the app</p>" }));
  await mp.goto(`/oauth/authorize?${q}`);
  // Not signed in yet: the sign-in page comes first and returns to the consent screen.
  await expect(mp).toHaveURL(/\/sign-in\?next=%2Foauth%2Fauthorize/);
  await clearSignInLimits();
  await fillSignInForm(mp, member.email, member.password);
  await mp.getByRole("button", { name: "Sign in" }).click();

  const consent = mp.getByTestId("oauth-consent");
  await expect(consent.getByText("Connect Claude to Workloop")).toBeVisible();
  await expect(consent.getByText("app.example.test")).toBeVisible();
  await expect(mp.getByRole("checkbox", { name: /Read/ })).toBeDisabled();
  await expect(mp.getByRole("checkbox", { name: /Write/ })).toBeChecked();
  // Delete starts unticked even though the app asked for it.
  await expect(mp.getByRole("checkbox", { name: /Delete/ })).not.toBeChecked();
  await mp.getByRole("button", { name: "Allow" }).click();
  await expect(mp).toHaveURL(/^https:\/\/app\.example\.test\/oauth\/callback\?/);
  const back = new URL(mp.url());
  expect(back.searchParams.get("state")).toBe("xyz");
  expect(back.searchParams.get("iss")).toBe(BASE_URL);

  // The app trades the code for tokens; the token works on /api/mcp.
  const tok = await mp.request.post("/api/oauth/token", {
    form: { grant_type: "authorization_code", client_id, code: back.searchParams.get("code")!, code_verifier: verifier, redirect_uri: CALLBACK },
  });
  expect(tok.status()).toBe(200);
  const { access_token, scope } = await tok.json();
  expect(scope).toBe("read write");
  const who = await mp.request.post("/api/mcp", {
    headers: { authorization: `Bearer ${access_token}`, "content-type": "application/json" },
    data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "whoami", arguments: {} } },
  });
  expect(JSON.stringify(await who.json())).toContain(member.email);

  // On the Integrations tab, Claude's card now says Connected (in green) and its button says Manage.
  const proj = await createProjectViaApi(page);
  await mp.goto(`/p/${proj.key}/integrations`);
  const claudeCard = mp.getByTestId("integration-claude");
  await expect(claudeCard.getByText("Connected", { exact: true })).toHaveClass(/emerald|success/);
  // The Claude app's tag on the card has a check; Claude Code's doesn't.
  await expect(claudeCard.getByTestId("ai-tag-claude").getByLabel("connected")).toBeVisible();
  await expect(claudeCard.getByTestId("ai-tag-claude-code").getByLabel("connected")).toHaveCount(0);
  await expect(mp.getByTestId("connect-claude")).toHaveCount(0);
  await mp.getByTestId("manage-claude").click();
  await expect(mp.getByTestId("integration-panel").getByText("Your connections")).toBeVisible();
  await mp.keyboard.press("Escape");

  // Profile › Connected apps lists it, and Remove stops it.
  await mp.goto("/settings/profile");
  const section = mp.locator("#connected-apps");
  await expect(section.getByText("Claude", { exact: true })).toBeVisible();
  await expect(section.getByText("app.example.test", { exact: false })).toBeVisible();
  await section.getByRole("button", { name: "Remove Claude" }).click();
  // The confirm shows in the row itself, not in a window on top.
  await expect(mp.getByRole("dialog")).toHaveCount(0);
  await section.getByRole("button", { name: "Yes, remove Claude" }).click();
  await expect(mp.getByText("App removed")).toBeVisible();
  await expect(section.getByText("No apps yet")).toBeVisible();
  const after = await mp.request.post("/api/mcp", {
    headers: { authorization: `Bearer ${access_token}`, "content-type": "application/json" },
    data: { jsonrpc: "2.0", id: 2, method: "tools/list" },
  });
  expect(after.status()).toBe(401);
  await ctx.close();

  const s2 = await api(page).get<{ settings: { version: number } }>("/admin/mcp");
  await api(page).patch("/admin/mcp", { version: s2.settings.version, mcp_enabled: false });
});

test("the Integrations tab lists every supported app with its state and setup steps", async ({ page }) => {
  const owner = await createUser("admin", "int-owner");
  await signIn(page, owner);
  const p = await createProjectViaApi(page);
  await page.goto(`/p/${p.key}/integrations`);
  await expect(page.getByRole("heading", { name: "Integrations", level: 1 })).toBeVisible();
  await expect(page.getByTestId("integrations-count")).toContainText("14");
  for (const id of ["claude", "chatgpt", "cursor", "antigravity", "vscode", "github", "bitbucket", "slack", "teams", "discord", "google_chat", "intercom", "webhook"]) {
    await expect(page.getByTestId(`integration-${id}`)).toBeVisible();
  }
  // Logos load from public/brands.
  const logo = page.getByTestId("integration-github").locator("img");
  await expect(logo).toHaveAttribute("src", "/brands/github.svg");
  await expect.poll(() => logo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);

  await page.getByRole("tab", { name: /AI apps/ }).click();
  await expect(page.getByTestId("integration-github")).toHaveCount(0);
  await page.getByTestId("integration-antigravity").getByRole("heading", { name: "Antigravity" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Connect Antigravity to Workloop")).toBeVisible();
  await expect(dialog.getByText("Press Authenticate next to Workloop", { exact: false })).toBeVisible();
  // The window shows only the app you picked, with no list of the other apps.
  await expect(dialog.getByRole("tab")).toHaveCount(0);
  await expect(dialog.getByText("Add custom connector")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  // Claude is one card (tagged Claude app and Claude Code); its side panel has a tab for each.
  await expect(page.getByTestId("integration-claude").getByTestId("ai-tag-claude-code")).toBeVisible();
  await expect(page.getByTestId("integration-claude").getByText("Coding agent")).toHaveCount(0);
  await page.getByTestId("connect-claude").click();
  await expect(dialog.getByRole("tab")).toHaveCount(2);
  await dialog.getByTestId("ai-surface-claude-code").click();
  await expect(dialog.getByText("Coding agent").first()).toBeVisible();
  await expect(dialog.getByText("Connect Claude Code to Workloop")).toBeVisible();
  await expect(dialog.getByText("claude mcp add --transport http --scope user workloop", { exact: false }).first()).toBeVisible();
  await expect(dialog.getByText("Server address")).toHaveCount(0);
  for (const other of ["one-click-claude", "one-click-chatgpt", "one-click-cursor", "one-click-vscode", "one-click-antigravity"]) {
    await expect(dialog.getByTestId(other)).toHaveCount(0);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  // Connect on Claude shows the steps in Workloop first; Claude opens only from the button inside.
  await page.evaluate(() => { (window as unknown as { opened: string[] }).opened = []; window.open = ((u: string) => { (window as unknown as { opened: string[] }).opened.push(String(u)); return null; }) as typeof window.open; });
  await expect(page.getByTestId("integration-claude").getByRole("button", { name: "Steps" })).toHaveCount(0);
  await page.getByTestId("connect-claude").click();
  await expect(dialog.getByText("Connect Claude app to Workloop")).toBeVisible();
  await expect(dialog.getByText("Add custom connector")).toBeVisible();
  await expect(dialog.getByText("Copy your Workloop address")).toBeVisible();
  await expect(dialog.getByTestId("one-click-vscode")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { opened: string[] }).opened)).toEqual([]);
  await dialog.getByTestId("one-click-claude").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { opened: string[] }).opened)).toEqual(["https://claude.ai/customize/connectors"]);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  // ChatGPT works the same way, with its own steps.
  await page.getByTestId("connect-chatgpt").click();
  await expect(dialog.getByText("Connect ChatGPT to Workloop")).toBeVisible();
  await expect(dialog.getByText("Add custom MCP server")).toBeVisible();
  await expect(dialog.getByText("Create as a plugin")).toBeVisible();
  await expect(dialog.getByTestId("one-click-chatgpt")).toHaveText(/Open ChatGPT/);
});
