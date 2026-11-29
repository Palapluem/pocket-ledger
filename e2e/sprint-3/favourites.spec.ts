import { expect, type Page, test } from "@playwright/test";

import { E2E_USERS } from "../fixtures";

// Sprint 3 F-08 favourites (FR-11); contract docs/sprints/sprint-3/contract.md.

const CARD = "Credit card (Loan taken / card)";
const DINING = "Dining (Expense)";

const signIn = async (page: Page) => {
	await page.goto("/login");
	await page.getByLabel("Email").fill(E2E_USERS.favourer.email);
	await page.getByLabel("Password").fill(E2E_USERS.favourer.password);
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(page).toHaveURL(/\/overview$/);
};

test.describe("TEST-F08-14 / AC-F08-14 favourites in the browser", () => {
	test("mark a favourite, start a new entry from it, then remove it", async ({
		page,
	}) => {
		await signIn(page);
		await page
			.getByRole("link", { name: "Make a payment or record a charge" })
			.click();
		await page
			.getByLabel("Pay from or charge to")
			.selectOption({ label: CARD });
		await page.getByLabel("Total (THB)").fill("250.00");
		await page.getByLabel("Line 1 account").selectOption({ label: DINING });
		await page.getByLabel("Line 1 amount").fill("250.00");
		await page.getByRole("button", { name: "Save" }).click();
		await expect(page).toHaveURL(/\/overview$/);

		await page.goto("/transactions");
		await page.getByRole("button", { name: /^View .* transaction$/ }).click();
		await page.getByRole("button", { name: "Mark as favourite" }).click();
		await expect(
			page.getByRole("button", { name: "Remove from favourites" }),
		).toBeVisible();

		await page.getByRole("link", { name: "Favourites" }).click();
		await expect(page).toHaveURL(/\/favourites$/);
		const list = page.getByRole("list", { name: "Favourite transactions" });
		await expect(list.getByRole("listitem")).toHaveCount(1);
		await expect(list).toContainText("฿250.00");

		await list.getByRole("link", { name: "Start new entry" }).click();
		await expect(page).toHaveURL(/\/transactions\/[0-9a-f-]+\/duplicate$/);
		await expect(page.getByLabel("Total (THB)")).toHaveValue("250.00");
		await page.getByRole("button", { name: "Save new transaction" }).click();
		await expect(page).toHaveURL(/\/overview$/);
		await expect(page.getByTestId("balance-Credit card")).toHaveText("500.00");
		await expect(
			page.getByRole("region", { name: "History" }).locator("ul.history > li"),
		).toHaveCount(2);

		await page.goto("/favourites");
		await expect(
			page
				.getByRole("list", { name: "Favourite transactions" })
				.getByRole("listitem"),
		).toHaveCount(1);
		await page.getByRole("button", { name: "Remove from favourites" }).click();
		await expect(page.getByText("No favourites yet.")).toBeVisible();
	});
});
