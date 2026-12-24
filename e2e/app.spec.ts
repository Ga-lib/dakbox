import { expect, test, type Page } from "@playwright/test";

const unique = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;

async function signUp(page: Page, name = "Nadia Rahman") {
  const email = `nadia${unique()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("a-long-password");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/app$/);
  return email;
}

async function menu(page: Page, name: string) {
  const button = page.getByText("Menu", { exact: true });
  if (await button.isVisible()) await button.click();
  await page.getByRole("link", { name, exact: true }).filter({ visible: true }).click();
}

test("a letter from the home page arrives, hits the limit and opens after an upgrade", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Your message").fill("Do you deliver to Chattogram?");
  await page.getByRole("button", { name: "Send and see it arrive" }).click();
  await expect(page.getByRole("heading", { name: "Mitti Ceramics" })).toBeVisible();

  await page.getByRole("link", { name: "Send a test message" }).click();
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: "Send test message" }).click();
    await expect(page.getByText("Sent. It is in the inbox now.")).toBeVisible();
    await page.waitForTimeout(300);
  }
  await page.getByRole("navigation", { name: "Form pages" }).getByRole("link", { name: "Messages" }).click();
  await expect(page.getByText("Do you deliver to Chattogram?")).toBeVisible();
  await page.getByRole("link", { name: "Locked message" }).first().click();
  await expect(page.getByRole("heading", { name: "This message is locked" })).toBeVisible();

  await page.getByRole("link", { name: "See the plans" }).click();
  await page.getByRole("button", { name: "Upgrade to Pro" }).click();
  await page.getByRole("button", { name: "Try a card that is declined" }).click();
  await expect(page.getByText("The test bank declined this card")).toBeVisible();
  await page.getByRole("button", { name: "Pay with the test card" }).click();
  await expect(page.getByText("You are on the Pro plan")).toBeVisible();
  await expect(page.getByRole("cell", { name: "$9" })).toBeVisible();

  await page.getByRole("button", { name: "Let the payment fail" }).click();
  await expect(page.getByText("Your last payment failed.")).toBeVisible();
  await page.getByRole("button", { name: "Renew now" }).click();
  await expect(page.getByText("Your last payment failed.")).toBeHidden();

  await menu(page, "Forms");
  await page.getByRole("link", { name: "Contact page" }).click();
  await expect(page.getByText("Locked message")).toHaveCount(0);
});

test("a new customer makes a form, reads, sorts and deletes messages", async ({ page, request }) => {
  await signUp(page);
  await page.getByRole("link", { name: "Create a form" }).click();
  await page.getByLabel("Name").fill("Shop contact");
  await page.getByRole("button", { name: "Create form" }).click();
  await expect(page.getByRole("heading", { name: "Shop contact" })).toBeVisible();
  const id = page.url().match(/forms\/(f_\w+)/)![1];

  const sent = await request.post(`/f/${id}`, { form: { name: "<b>Arif</b>", email: "arif@example.com", message: "Is this <script>alert(1)</script> safe?" }, maxRedirects: 0 });
  expect(sent.status()).toBe(303);
  await request.post(`/f/${id}`, { data: { name: "Bot", message: "x", _gotcha: "1" } });

  await page.goto(`/app/forms/${id}`);
  await expect(page.getByText("Unread", { exact: true }).last()).toBeAttached();
  await page.getByRole("link", { name: "<b>Arif</b>" }).click();
  await expect(page.getByRole("definition").filter({ hasText: "Is this <script>" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Reply by email" })).toHaveAttribute("href", /^mailto:arif@example.com\?subject=/);

  await page.goto(`/app/forms/${id}?show=new`);
  await expect(page.getByRole("heading", { name: "Nothing unread" })).toBeVisible();
  await page.getByRole("link", { name: "Spam" }).click();
  await page.getByLabel("Select the message from Bot").check();
  await page.getByRole("button", { name: "Not spam" }).click();
  await expect(page.getByRole("heading", { name: "No spam" })).toBeVisible();

  await page.goto(`/app/forms/${id}`);
  await page.getByLabel("Select all").check();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "No messages yet" })).toBeVisible();
});

test("an API key works until it is deleted", async ({ page, request }) => {
  await signUp(page);
  await menu(page, "API keys");
  await page.getByLabel("Name").fill("Script");
  await page.getByRole("button", { name: "Create key" }).click();
  const key = await page.locator("code", { hasText: /^dk_.{20,}/ }).innerText();
  const headers = { authorization: `Bearer ${key}` };
  expect((await request.get("/api/v1/usage", { headers })).status()).toBe(200);
  await page.getByRole("button", { name: "Delete Script" }).click();
  await expect(page.getByRole("heading", { name: "No keys yet" })).toBeVisible();
  expect((await request.get("/api/v1/usage", { headers })).status()).toBe(401);
});

test("a teammate joins with an invite, and only the owner sees billing buttons", async ({ page, browser }) => {
  await signUp(page, "Owner Olga");
  await menu(page, "Plan and billing");
  await page.getByRole("button", { name: "Upgrade to Pro" }).click();
  await page.getByRole("button", { name: "Pay with the test card" }).click();
  await expect(page.getByText("You are on the Pro plan")).toBeVisible();
  await menu(page, "Team");
  await page.getByRole("button", { name: "Create invite link" }).click();
  const link = await page.locator("code", { hasText: "/invite/" }).innerText();

  const other = await (await browser.newContext()).newPage();
  await other.goto(link);
  await other.getByRole("link", { name: "Create an account and join" }).click();
  await other.getByLabel("Your name").fill("Mate Mina");
  await other.getByLabel("Email").fill(`mina${unique()}@example.com`);
  await other.getByLabel("Password").fill("a-long-password");
  await other.getByRole("button", { name: "Create account" }).click();
  await other.getByRole("button", { name: "Join the workspace" }).click();
  await expect(other).toHaveURL(/\/app$/);
  await expect(other.getByRole("heading", { name: "Owner's workspace", exact: true })).toBeVisible();
  await other.goto("/app/billing");
  await expect(other.getByText("Only the workspace owner can change the plan.")).toBeVisible();
  await expect(other.getByRole("button", { name: /Upgrade|Cancel plan/ })).toHaveCount(0);
});

test("private pages stay private", async ({ page, browser }) => {
  await page.goto("/app/billing");
  await expect(page).toHaveURL(/\/login/);
  await signUp(page);
  expect((await page.goto("/admin"))!.status()).toBe(404);
  await page.goto("/app/forms");
  await page.getByLabel("Name").fill("Private");
  await page.getByRole("button", { name: "Create form" }).click();
  await expect(page).toHaveURL(/tab=setup/);
  const address = page.url();
  const stranger = await (await browser.newContext()).newPage();
  await signUp(stranger);
  expect((await stranger.goto(address))!.status()).toBe(404);
  expect((await stranger.goto(address.replace(/\?.*/, "/export")))!.status()).toBe(404);
});

test("sign-in works, and a wrong password does not", async ({ page }) => {
  const email = await signUp(page);
  await page.goto("/app/account");
  const signOut = page.getByRole("button", { name: "Sign out" }).filter({ visible: true });
  const button = page.getByText("Menu", { exact: true });
  if (await button.isVisible()) await button.click();
  await signOut.click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Invalid" })).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await page.getByLabel("Password").fill("a-long-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/app$/);
});

test("the admin is set up once and can suspend a user", async ({ page, browser }, info) => {
  test.skip(info.project.name !== "desktop", "The admin can be claimed only once per server.");
  const other = await (await browser.newContext()).newPage();
  const email = await signUp(other, "Noisy Ned");
  await signUp(page, "Boss");
  await page.goto("/setup-admin");
  await page.getByLabel("Setup code").fill("wrong");
  await page.getByRole("button", { name: "Make me the admin" }).click();
  await expect(page.getByText("That code is not right.")).toBeVisible();
  await page.getByLabel("Setup code").fill("only-for-browser-tests");
  await page.getByRole("button", { name: "Make me the admin" }).click();
  await expect(page.getByRole("heading", { name: "Business" })).toBeVisible();
  await page.goto(`/admin/users?q=${email}`);
  await page.getByRole("button", { name: "Suspend Noisy Ned" }).click();
  await expect(page.getByText("Suspended", { exact: true })).toBeVisible();
  await other.goto("/app");
  await expect(other).toHaveURL(/\/login/);
});

test("the demo shows the admin side with sample customers only", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Look around in the demo" }).click();
  await page.getByRole("link", { name: "See the admin side" }).click();
  await expect(page.getByText("Monthly revenue")).toBeVisible();
  await page.goto("/admin/users");
  await expect(page.getByRole("button", { name: /Suspend / }).first()).toBeDisabled();
  await expect(page.getByText("@example.com")).toHaveCount(0);
});
