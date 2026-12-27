import { test, expect, createUser, signIn, api } from "./fixtures";

test("an admin turns on the AI connection, a person makes a token and sees setup steps with it filled in", async ({ page, browser }) => {
  const adminUser = await createUser("admin", "ai-admin");
  const member = await createUser("member", "ai-member");

  await signIn(page, adminUser);
  await page.goto("/settings/ai");
  const allow = page.getByRole("switch", { name: "Allow the AI connection" });
  if ((await allow.getAttribute("aria-checked")) !== "true") {
    await allow.click();
    await expect(page.getByText("AI connection turned on")).toBeVisible();
  }
  await expect(page.getByText("Server address", { exact: true })).toBeVisible();
  // Each AI app is a card; clicking one opens its setup in a side panel.
  for (const id of ["claude", "chatgpt", "cursor", "vscode", "antigravity", "other"]) {
    await expect(page.getByTestId(`ai-app-${id}`)).toBeVisible();
  }
  await page.getByTestId("ai-app-claude").getByRole("heading", { name: "Claude" }).click();
  const aiPanel = page.getByTestId("ai-app-panel");
  await expect(aiPanel.getByText("Add custom connector")).toBeVisible();
  await expect(aiPanel.getByTestId("one-click-claude")).toBeVisible();
  // Claude's panel has a tab for its chat apps and one for Claude Code.
  await expect(aiPanel.getByRole("tab")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(aiPanel).toHaveCount(0);

  const ctx = await browser.newContext();
  const mp = await ctx.newPage();
  await signIn(mp, member);
  await mp.goto("/settings/profile");
  await mp.getByRole("button", { name: "New token" }).click();
  await mp.getByRole("dialog").getByLabel("Name").fill("Claude Desktop");
  // Tokens default to read-only now; Delete needs Write first.
  await mp.getByRole("checkbox", { name: "Write" }).click();
  await mp.getByRole("checkbox", { name: "Delete" }).click();
  await mp.getByRole("button", { name: "Make token" }).click();
  await expect(mp.getByText("Copy your new token now")).toBeVisible();
  const secret = (await mp.locator("code", { hasText: "wl_pat_" }).first().textContent())!.trim();
  expect(secret).toMatch(/^wl_pat_/);
  // Profile shows the AI apps as cards; the Claude Code steps carry the new token.
  await mp.getByTestId("ai-app-claude").click();
  const setup = mp.getByTestId("ai-app-panel");
  await setup.getByTestId("ai-surface-claude-code").click();
  await expect(setup.locator("pre", { hasText: secret })).toBeVisible();
  await mp.keyboard.press("Escape");
  await expect(setup).toHaveCount(0);

  // The token works against the MCP endpoint.
  const res = await mp.request.post("/api/mcp", {
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
    data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "whoami", arguments: {} } },
  });
  expect(res.status()).toBe(200);
  expect(JSON.stringify(await res.json())).toContain(member.email);
  await expect(mp.getByText("delete", { exact: true })).toBeVisible();

  // Revoke it again.
  await mp.getByRole("button", { name: "Revoke Claude Desktop" }).click();
  await expect(mp.getByText("Token revoked")).toBeVisible();
  await ctx.close();

  const s = await api(page).get<{ settings: { version: number } }>("/admin/mcp");
  await api(page).patch("/admin/mcp", { version: s.settings.version, mcp_enabled: false });
});
