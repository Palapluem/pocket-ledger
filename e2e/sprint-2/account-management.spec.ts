// Sprint 2 F-03 account management journey (S2-F03-STS-10 / S2-F03-AC-10, Issue #46).
import { expect, type Page, test } from "@playwright/test";

import { E2E_USERS } from "../fixtures";

const today = () =>
	new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(
		new Date(),
	);

const card = (page: Page, name: string) =>
	page
		.locator("article.account-card")
		.filter({ has: page.getByRole("heading", { name, exact: true }) });

const createAccount = async (page: Page, name: string, type: string) => {
	await page.getByLabel("Account name").fill(name);
	await page.getByLabel("Account type").selectOption({ label: type });
	await page.getByRole("button", { name: "Create account" }).click();
};

const saveOpening = async (page: Page, name: string, amount: string) => {
	const target = card(page, name);
	await target.getByLabel("Opening balance amount (THB)").fill(amount);
	await target.getByLabel("Opening balance date").fill(today());
	await target.getByRole("button", { name: "Save opening balance" }).click();
	await expect(target.getByRole("status")).toHaveText(
		"Opening balance saved and retrieved from the account record.",
	);
};

test.describe("S2-F03-STS-10 / S2-F03-AC-10 account management in the browser", () => {
	test("create, reject a duplicate, initialize, use, rename and see the current name in history", async ({
		page,
	}) => {
		await page.goto("/login");
		await page.getByLabel("Email").fill(E2E_USERS.accounts.email);
		await page.getByLabel("Password").fill(E2E_USERS.accounts.password);
		await page.getByRole("button", { name: "Sign in" }).click();
		await expect(page).toHaveURL(/\/overview$/);
		await page.getByRole("link", { name: "Accounts" }).click();
		await expect(page.getByRole("heading", { name: "Accounts" })).toBeVisible();

		await createAccount(page, "Lent to Ben", "Loan given");
		await expect(page.getByText("Account created.")).toBeVisible();
		const lent = card(page, "Lent to Ben");
		await expect(lent).toContainText("Opening state not set");

		await createAccount(page, "lent to ben", "Loan given");
		await expect(
			page.getByRole("alert").filter({ hasText: "already" }),
		).toBeVisible();
		await expect(card(page, "lent to ben")).toHaveCount(0);

		await saveOpening(page, "Lent to Ben", "1000.00");
		await expect(lent).toContainText(today());
		await expect(lent).not.toContainText("Opening state not set");
		await saveOpening(page, "Bank", "100.00");

		await createAccount(page, "Gifts", "Expense");
		await expect(card(page, "Gifts")).toBeVisible();

		await page
			.getByRole("link", { name: "Make a payment or record a charge" })
			.click();
		await page
			.getByLabel("Pay from or charge to")
			.selectOption({ label: "Bank (Cash / bank)" });
		await page.getByLabel("Total (THB)").fill("50.00");
		await page
			.getByLabel("Line 1 account")
			.selectOption({ label: "Gifts (Expense)" });
		await page.getByLabel("Line 1 amount").fill("50.00");
		await page.getByRole("button", { name: "Save" }).click();
		await expect(page).toHaveURL(/\/overview$/);

		await page.getByRole("link", { name: "Accounts" }).click();
		const gifts = card(page, "Gifts");
		await gifts.getByLabel("New name for Gifts").fill("Presents");
		await gifts.getByRole("button", { name: "Rename Gifts" }).click();
		const presents = card(page, "Presents");
		await expect(presents.getByRole("status")).toHaveText("Account renamed.");
		await page.reload();
		await expect(card(page, "Presents")).toBeVisible();
		await expect(card(page, "Gifts")).toHaveCount(0);

		await page.getByRole("link", { name: "Transaction history" }).click();
		await page
			.getByRole("button", { name: `View ${today()} transaction` })
			.click();
		const detail = page.getByRole("article", { name: "Transaction detail" });
		await expect(detail).toContainText("Presents · ฿50.00");
		await expect(detail).not.toContainText("Gifts");
	});
});
