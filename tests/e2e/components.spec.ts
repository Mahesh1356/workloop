import { test, expect, createUser, signIn, api, createProjectViaApi, createItemViaApi } from "./fixtures";

test("WL-28: create a component, put a ticket in it, open its tickets, and delete it", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, await createUser("member", "components"));
  const { key } = await createProjectViaApi(page, { method: "kanban" });
  await createItemViaApi(page, key, { title: "Has a component" });
  await createItemViaApi(page, key, { title: "Has none" });

  await page.goto(`/p/${key}/components`);
  await page.getByRole("button", { name: "Create a component" }).click();
  const form = page.getByRole("dialog", { name: "New component" });
  await form.getByLabel("Name").fill("Payments");
  await form.getByLabel("Description").fill("Cards and invoices");
  await form.getByRole("button", { name: "Create component" }).click();
  const row = page.getByRole("row", { name: /Payments/ });
  await expect(row).toContainText("No tickets");

  // Set it from the ticket's details.
  await page.goto(`/p/${key}/items/1`);
  // The page has a phone and a desktop copy of the details; only one shows.
  const prop = page.getByTestId("prop-components").filter({ visible: true });
  await prop.getByRole("button").click();
  await page.getByRole("option", { name: "Payments" }).click();
  await page.keyboard.press("Escape");
  await expect(prop).toContainText("Payments");
  await expect.poll(async () => (await api(page).get(`/projects/${key}/items/1`)).item.component_ids.length).toBe(1);

  // From the overview to just its tickets.
  await page.goto(`/p/${key}/components`);
  await row.getByRole("link", { name: "See 1 ticket in Payments" }).click();
  await expect(page).toHaveURL(new RegExp(`/p/${key}/list$`));
  await expect(page.getByText("Has a component")).toBeVisible();
  await expect(page.getByText("Has none")).toHaveCount(0);

  await page.goto(`/p/${key}/components`);
  await row.getByRole("button", { name: "Payments actions" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete component" }).click();
  await expect(page.getByText("No components yet")).toBeVisible();
  expect((await api(page).get(`/projects/${key}/items`)).total).toBe(2);
});
