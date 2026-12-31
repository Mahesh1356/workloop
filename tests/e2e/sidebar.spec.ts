import { test, expect, createUser, signIn, api, createProjectViaApi } from "./fixtures";

test("collapsed sidebar scrolls to icons below the edge on a short window (WL-147)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 600 });
  await signIn(page, await createUser("member", "sidebar"));
  // Fill the Projects and Forms lists (each shows 5, then "Show more").
  for (let i = 0; i < 6; i++) {
    await createProjectViaApi(page, { method: "kanban" });
    await api(page).post("/forms", { title: `Sidebar form ${i}` });
  }
  await page.goto("/my-work");
  await page.getByRole("button", { name: "Toggle Sidebar" }).first().click();
  const sidebar = page.locator('[data-slot="sidebar"][data-collapsible="icon"]');
  await expect(sidebar).toBeVisible();

  const content = sidebar.locator('[data-sidebar="content"]');
  const footer = sidebar.locator('[data-sidebar="footer"]');
  const last = content.locator('a[href^="/forms/"]').last();
  await expect(last).toBeAttached();
  await expect(last).not.toBeInViewport();
  // Measure once the sidebar has finished sliding closed.
  await sidebar.evaluate((el) => Promise.allSettled(el.getAnimations({ subtree: true }).map((x) => x.finished)));
  const footerBefore = await footer.boundingBox();

  await content.hover();
  await page.mouse.wheel(0, 2000);
  await expect(last).toBeInViewport({ ratio: 1 });
  expect(await footer.boundingBox()).toEqual(footerBefore);
  // Nothing sideways, and the scrollbar takes no room from the icons.
  expect(await content.evaluate((el: HTMLElement) => [el.scrollLeft, el.offsetWidth - el.clientWidth])).toEqual([0, 0]);

  await last.hover();
  // The tooltip of the icon the mouse came from may still be fading out.
  await expect(page.locator('[data-slot="tooltip-content"]:not([data-state="closed"])')).toHaveText(/Sidebar form/);
  const href = await last.getAttribute("href");
  await last.click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
});
