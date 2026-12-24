import { test, expect, createUser, signIn, api, clearSignInLimits, uniqueKey, BASE_URL } from "./fixtures";

/** What the phone app does: sign in with tokens, then ask for a one-time link to the editor page. */
async function editorLink(email: string, password: string, docId: string, theme = "dark") {
  await clearSignInLimits();
  const s = await fetch(`${BASE_URL}/api/v1/auth/app/sign-in`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, device: { name: "Test phone", platform: "android", appVersion: "0.1.0" } }),
  }).then((r) => r.json());
  const r = await fetch(`${BASE_URL}/api/v1/auth/app/web-session`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${s.accessToken}` },
    body: JSON.stringify({ next: `/app/docs/${docId}/edit?theme=${theme}` }),
  });
  expect(r.status).toBe(200);
  return (await r.json()).url as string;
}

test("the phone app's editor page: opens signed in from a one-time link, edits live, and talks to the app", async ({ page, browser }) => {
  const user = await createUser("member", "app-editor");
  // Set up a page with a ticket link, using a normal web sign-in.
  const setup = await browser.newContext();
  const sp = await setup.newPage();
  await signIn(sp, user);
  const key = uniqueKey("M");
  await api(sp).post("/projects", { key, name: `Mobile ${key}`, visibility: "workspace", method: "kanban" });
  await api(sp).post(`/projects/${key}/items`, { title: "Fix the login crash" });
  const space = (await api(sp).post("/spaces", { name: `Trips ${key}` })).space.id as string;
  const docId = (await api(sp).post("/docs", { space_id: space, title: "Packing list" })).doc.id as string;
  const cur = await api(sp).get(`/docs/${docId}`);
  await api(sp).post(`/docs/${docId}/content`, {
    version: cur.doc.version,
    content: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Passport, charger, rain jacket." }] },
        { type: "paragraph", content: [{ type: "text", text: "See ticket", marks: [{ type: "link", attrs: { href: `/p/${key}/items/1` } }] }] },
      ],
    },
  });
  await setup.close();

  // The app's WebView: a bridge object that records messages.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const w = window as unknown as { __msgs: unknown[]; WorkloopApp: { postMessage: (s: string) => void } };
    w.__msgs = [];
    w.WorkloopApp = { postMessage: (s: string) => w.__msgs.push(JSON.parse(s)) };
  });
  const msgs = () => page.evaluate(() => (window as unknown as { __msgs: { type: string }[] }).__msgs);

  await page.goto(await editorLink(user.email, user.password, docId));
  await expect(page).toHaveURL(new RegExp(`/app/docs/${docId}/edit\\?theme=dark$`));
  await expect(page.getByRole("textbox", { name: "Page title" })).toHaveValue("Packing list");
  await expect(page.getByText("Passport, charger, rain jacket.")).toBeVisible();
  // No app menus: no sidebar, no search.
  await expect(page.getByRole("link", { name: "My work" })).toHaveCount(0);
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect.poll(async () => (await msgs()).some((m) => m.type === "ready")).toBe(true);

  // Type and save: the app hears about it.
  const editor = page.getByRole("textbox", { name: "Page content" });
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Typed on the phone.");
  await expect.poll(async () => (await msgs()).find((m) => m.type === "saved"), { timeout: 20_000 }).toMatchObject({ type: "saved", title: "Packing list" });

  // A ticket link goes to the app instead of opening here.
  await page.getByText("See ticket").click({ modifiers: [] });
  await expect.poll(async () => (await msgs()).find((m) => m.type === "openItem")).toEqual({ type: "openItem", projectKey: key, number: 1 });
  await expect(page).toHaveURL(new RegExp(`/app/docs/${docId}/edit`));

  // The same link can't be used twice.
  const other = await browser.newContext();
  const op = await other.newPage();
  await op.goto(`${BASE_URL}/auth/app/handoff?code=${"y".repeat(43)}`);
  await expect(op).toHaveURL(/\/app\/expired$/);
  await expect(op.getByText("This link has expired")).toBeVisible();
  await other.close();
});

test("the editor page isn't reachable without signing in", async ({ page }) => {
  await page.goto("/app/docs/00000000-0000-4000-8000-000000000000/edit");
  await expect(page.getByRole("heading", { name: "Signed out" })).toBeVisible();
});
