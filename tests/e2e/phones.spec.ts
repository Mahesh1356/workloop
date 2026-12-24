import { test, expect, createUser, signIn, clearSignInLimits, BASE_URL } from "./fixtures";

/** Sign in the way the phone app does and return its tokens. */
async function appSignIn(email: string, password: string, name: string) {
  await clearSignInLimits();
  const res = await fetch(`${BASE_URL}/api/v1/auth/app/sign-in`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, device: { name, platform: "ios", appVersion: "0.1.0" } }),
  });
  expect(res.status).toBe(200);
  return (await res.json()) as { accessToken: string };
}

test("Profile lists signed-in phones, and Remove signs the phone out at once", async ({ page }) => {
  const user = await createUser("member", "phones");
  const phone = await appSignIn(user.email, user.password, "Priya's iPhone");
  await appSignIn(user.email, user.password, "Work Pixel");

  await signIn(page, user);
  await page.goto("/settings/profile");
  const list = page.getByRole("list", { name: "Signed-in phones" });
  await expect(list.getByText("Priya's iPhone")).toBeVisible();
  await expect(list.getByText("Work Pixel")).toBeVisible();
  await expect(list.getByText(/iPhone or iPad · app 0\.1\.0/).first()).toBeVisible();

  await page.getByRole("button", { name: "Remove Priya's iPhone" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Phone removed")).toBeVisible();
  await expect(list.getByText("Priya's iPhone")).toHaveCount(0);

  const me = await fetch(`${BASE_URL}/api/v1/me`, { headers: { authorization: `Bearer ${phone.accessToken}` } });
  expect(me.status).toBe(401);
});
