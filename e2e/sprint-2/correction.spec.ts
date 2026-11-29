import { expect, type Page, test } from "@playwright/test";

import { E2E_USERS } from "../fixtures";

// Sprint 2 F-07 (D-09) browser journey; contract
// docs/sprints/sprint-2/f07-transaction-correction.md. Hand-written expected values.

const CARD = "Credit card (Loan taken / card)";
const DINING = "Dining (Expense)";
const GROCERIES = "Groceries (Expense)";

const signIn = async (page: Page) => {
	await page.goto("/login");
	await page.getByLabel("Email").fill(E2E_USERS.corrector.email);
	await page.getByLabel("Password").fill(E2E_USERS.corrector.password);
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(page).toHaveURL(/\/overview$/);
};

const openCorrection = async (page: Page) => {
	await page.goto("/transactions");
	await page.getByRole("button", { name: /^View .* transaction$/ }).click();
	await page.getByRole("link", { name: "Correct this transaction" }).click();
	await expect(page).toHaveURL(/\/transactions\/[0-9a-f-]+\/correct$/);
};

test.describe("TEST-F07-11 / AC-F07-11 correct a saved transaction in the browser", () => {
	test("a prefilled correction replaces the split; an invalid one changes nothing", async ({
		page,
	}) => {
		await signIn(page);

		// Record the original 1,200.00 card charge (700 + 500).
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
		await page.getByRole("button", { name: "Save" }).click();
		await expect(page).toHaveURL(/\/overview$/);
		await expect(page.getByTestId("balance-Credit card")).toHaveText(
			"1,200.00",
		);

		// Open the correction form from history: the saved values are prefilled.
		await openCorrection(page);
		await expect(
			page.getByRole("heading", { name: "Correct this transaction" }),
		).toBeVisible();
		await expect(
			page.getByLabel("Pay from or charge to").locator("option:checked"),
		).toHaveText(CARD);
		await expect(page.getByLabel("Total (THB)")).toHaveValue("1200.00");
		await expect(
			page.getByLabel("Line 1 account").locator("option:checked"),
		).toHaveText(DINING);
		await expect(page.getByLabel("Line 1 amount")).toHaveValue("700.00");
		await expect(
			page.getByLabel("Line 2 account").locator("option:checked"),
		).toHaveText(GROCERIES);
		await expect(page.getByLabel("Line 2 amount")).toHaveValue("500.00");

		await page.getByLabel("Total (THB)").fill("1500.00");
		await page.getByLabel("Line 1 amount").fill("900.00");
		await page.getByLabel("Line 2 amount").fill("600.00");
		await page.getByRole("button", { name: "Save correction" }).click();
		await expect(page).toHaveURL(/\/overview$/);
		await expect(page.getByTestId("balance-Credit card")).toHaveText(
			"1,500.00",
		);
		await expect(page.getByTestId("balance-Dining")).toHaveText("900.00");
		await expect(page.getByTestId("balance-Groceries")).toHaveText("600.00");
		await expect(page.getByTestId("expense")).toHaveText("1,500.00");
		const history = page.getByRole("region", { name: "History" });
		await expect(history.locator("ul.history > li")).toHaveCount(1);
		await expect(history.getByText("Dining: 900.00")).toBeVisible();

		await page.goto("/transactions");
		await page.getByRole("button", { name: /^View .* transaction$/ }).click();
		await expect(page.getByText("Last corrected")).toBeVisible();

		// An invalid correction (900 + 500 against 1,500) shows the server message.
		await openCorrection(page);
		await expect(page.getByLabel("Total (THB)")).toHaveValue("1500.00");
		await page.getByLabel("Line 2 amount").fill("500.00");
		await page.getByRole("button", { name: "Save correction" }).click();
		await expect(page.getByRole("alert")).toContainText(
			"Allocations must add up exactly to the total.",
		);
		await page.reload();
		await expect(page.getByLabel("Total (THB)")).toHaveValue("1500.00");
		await expect(page.getByLabel("Line 2 amount")).toHaveValue("600.00");
		await page.goto("/overview");
		await expect(page.getByTestId("balance-Credit card")).toHaveText(
			"1,500.00",
		);
	});
});
