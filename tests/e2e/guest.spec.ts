import { test, expect, createUser, signIn, createProjectViaApi, createItemViaApi, clearSignInLimits, type E2EUser } from "./fixtures";

let adminUser: E2EUser;

test.beforeAll(async () => {
  adminUser = await createUser("admin", "guestadmin");
});

test("journey 10: guest invite link, guest sees only the one project", async ({ page, newContext }) => {
  test.setTimeout(120_000);
  await signIn(page, adminUser);
  const shared = await createProjectViaApi(page, { name: `Client portal ${Date.now().toString(36)}`, visibility: "private" });
  const secret = await createProjectViaApi(page, { name: `Internal only ${Date.now().toString(36)}`, visibility: "workspace" });
  await createItemViaApi(page, shared.key, { title: "Visible to the guest" });
  await createItemViaApi(page, secret.key, { title: "Hidden from the guest" });

  // Admin creates a guest invite for one project in Settings > People
  await page.goto("/settings/people");
  await page.getByRole("button", { name: "Invite people" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Invite people" });
  const role = dialog.getByRole("combobox", { name: "Role", exact: true });
  await expect(role).toHaveText("Member");
  await role.click();
  await page.getByRole("option", { name: "Guest", exact: true }).click();
  await dialog.locator("label", { hasText: shared.key }).getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Create invite link" }).click();
  const ready = page.getByRole("dialog", { name: "Invite link ready" });
  const linkBox = ready.getByRole("textbox", { name: "Invite link" });
  await expect(linkBox).toHaveValue(/\/invite\/.+/);
  const link = new URL(await linkBox.inputValue());
  await ready.getByRole("button", { name: "Done" }).click();

  // The guest opens the link in a fresh browser and joins
  const guestPage = await (await newContext()).newPage();
  await clearSignInLimits();
  await guestPage.goto(link.pathname + link.search);
  const email = `e2e-guest-${Date.now().toString(36)}@test.workloop.dev`;
  await expect(async () => {
    // Retry until the values stick (typing before hydration can be wiped).
    await guestPage.getByLabel("Your name").fill("Gail Guest");
    await guestPage.getByLabel("Work email").fill(email);
    await guestPage.getByLabel("Choose a password").fill("guest-password-123");
    await guestPage.waitForTimeout(150);
    await expect(guestPage.getByLabel("Your name")).toHaveValue("Gail Guest", { timeout: 500 });
    await expect(guestPage.getByLabel("Work email")).toHaveValue(email, { timeout: 500 });
  }).toPass({ timeout: 15_000 });
  await guestPage.getByRole("button", { name: "Create account and join" }).click();
  // Saving recovery codes is required right after joining (WL-74).
  await expect(guestPage.getByRole("list", { name: "Recovery codes" }).getByRole("listitem")).toHaveCount(10, { timeout: 30_000 });
  const saved = guestPage.waitForEvent("download");
  await guestPage.getByRole("button", { name: "Download" }).click();
  await saved;
  await guestPage.getByLabel(/I saved my recovery codes/).check();
  await guestPage.getByRole("button", { name: "Continue to Workloop" }).click();
  await expect(guestPage).toHaveURL(/\/my-work/, { timeout: 30_000 });

  // Sidebar: exactly the one project
  const projectsGroup = guestPage.locator('[data-sidebar="group"]').filter({ has: guestPage.getByRole("link", { name: "Projects", exact: true }) });
  await expect(projectsGroup.getByText(shared.name)).toBeVisible();
  await expect(projectsGroup.locator(':scope > [data-sidebar="group-content"] > ul > [data-sidebar="menu-item"]')).toHaveCount(1);
  await expect(projectsGroup.getByText(secret.name)).toHaveCount(0);
  // Guests can't create projects or tickets
  await expect(guestPage.getByRole("button", { name: "New project" })).toHaveCount(0);
  await expect(guestPage.getByRole("button", { name: "New ticket" })).toHaveCount(0);

  // The shared project opens; the other one doesn't
  await guestPage.goto(`/p/${shared.key}/list`);
  await expect(guestPage.locator("tr", { hasText: "Visible to the guest" })).toBeVisible();
  await guestPage.goto(`/p/${secret.key}/list`);
  await expect(guestPage.getByText("Project not found")).toBeVisible();
  await expect(guestPage.getByText("Hidden from the guest")).toHaveCount(0);
});
