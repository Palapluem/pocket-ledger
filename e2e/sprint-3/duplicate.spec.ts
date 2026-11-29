import { expect, type Page, test } from "@playwright/test";

import { E2E_USERS } from "../fixtures";

// Sprint 3 F-08 editable duplicate (FR-12); contract docs/sprints/sprint-3/contract.md.
// Hand-written expected values.

const CARD = "Credit card (Loan taken / card)";
const DINING = "Dining (Expense)";
const GROCERIES = "Groceries (Expense)";

const bangkokToday = () =>
	new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(
		new Date(),
	);

const signIn = async (page: Page) => {
	await page.goto("/login");
	await page.getByLabel("Email").fill(E2E_USERS.duplicator.email);
	await page.getByLabel("Password").fill(E2E_USERS.duplicator.password);
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(page).toHaveURL(/\/overview$/);
};

/** Opens the duplicate form from the oldest (original) history entry. */
const openDuplicate = async (page: Page) => {
	await page.goto("/transactions");
	await page
		.getByRole("button", { name: /^View .* transaction$/ })
		.last()
		.click();
	await page
		.getByRole("link", { name: "Duplicate as new transaction" })
		.click();
	await expect(page).toHaveURL(/\/transactions\/[0-9a-f-]+\/duplicate$/);
};

test.describe("TEST-F08-04 / AC-F08-04 editable duplicate in the browser", () => {
	test("a prefilled duplicate dated today is saved as a new entry; the original is unchanged", async ({
		page,
	}) => {
		await signIn(page);

		// The original: a 1,200.00 card charge split 700 + 500 with a memo.
		await page
			.getByRole("link", { name: "Make a payment or record a charge" })
			.click();
		await page
			.getByLabel("Pay from or charge to")
			.selectOption({ label: CARD });
		await page.getByLabel("Total (THB)").fill("1200.00");
		await page.getByLabel("Line 1 account").selectOption({ label: DINING });
		await page.getByLabel("Line 1 amount").fill("700.00");
		await page.getByRole("button", { name: "Add line" }).click();
		await page.getByLabel("Line 2 account").selectOption({ label: GROCERIES });
		await page.getByLabel("Line 2 amount").fill("500.00");
		await page.getByLabel("Memo (optional)").fill("Weekly shop");
		await page.getByRole("button", { name: "Save" }).click();
		await expect(page).toHaveURL(/\/overview$/);

		await openDuplicate(page);
		await expect(
			page.getByRole("heading", { name: "Duplicate as a new transaction" }),
		).toBeVisible();
		await expect(
			page.getByLabel("Pay from or charge to").locator("option:checked"),
		).toHaveText(CARD);
		await expect(page.getByLabel("Date")).toHaveValue(bangkokToday());
		await expect(page.getByLabel("Total (THB)")).toHaveValue("1200.00");
		await expect(
			page.getByLabel("Line 1 account").locator("option:checked"),
		).toHaveText(DINING);
		await expect(page.getByLabel("Line 1 amount")).toHaveValue("700.00");
		await expect(
			page.getByLabel("Line 2 account").locator("option:checked"),
		).toHaveText(GROCERIES);
		await expect(page.getByLabel("Line 2 amount")).toHaveValue("500.00");
		await expect(page.getByLabel("Memo (optional)")).toHaveValue("Weekly shop");

		await page.getByLabel("Total (THB)").fill("1000.00");
		await page.getByLabel("Line 2 amount").fill("300.00");
		await page.getByRole("button", { name: "Save new transaction" }).click();
		await expect(page).toHaveURL(/\/overview$/);
		await expect(page.getByTestId("balance-Credit card")).toHaveText(
			"2,200.00",
		);
		await expect(page.getByTestId("balance-Dining")).toHaveText("1,400.00");
		await expect(page.getByTestId("balance-Groceries")).toHaveText("800.00");
		const history = page.getByRole("region", { name: "History" });
		await expect(history.locator("ul.history > li")).toHaveCount(2);

		// The original still shows its own values.
		await page.goto("/transactions");
		await page
			.getByRole("button", { name: /^View .* transaction$/ })
			.last()
			.click();
		const original = page.getByRole("article");
		await expect(original.getByText("฿1200.00")).toBeVisible();
		await expect(original.getByText("Groceries · ฿500.00")).toBeVisible();

		// An invalid duplicate (700 + 400 against 1,200) is rejected and adds nothing.
		await openDuplicate(page);
		await page.getByLabel("Line 2 amount").fill("400.00");
		await page.getByRole("button", { name: "Save new transaction" }).click();
		await expect(page.getByRole("alert")).toContainText(
			"Allocations must add up exactly to the total.",
		);
		await page.goto("/overview");
		await expect(
			page.getByRole("region", { name: "History" }).locator("ul.history > li"),
		).toHaveCount(2);
		await expect(page.getByTestId("balance-Credit card")).toHaveText(
			"2,200.00",
		);
	});
});
