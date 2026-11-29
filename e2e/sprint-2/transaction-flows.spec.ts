import { expect, type Page, test } from "@playwright/test";

import { E2E_USERS } from "../fixtures";

// S2-TEST-14 (docs/sprints/sprint-2/f04-f05-transaction-flows.md). Expected values are
// written by hand: every flows-user account opens at 0.00 today.

const signIn = async (page: Page) => {
	await page.goto("/login");
	await page.getByLabel("Email").fill(E2E_USERS.flows.email);
	await page.getByLabel("Password").fill(E2E_USERS.flows.password);
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(page).toHaveURL(/\/overview$/);
};

const openReceive = async (page: Page) => {
	await page.getByRole("link", { name: "Receive money" }).click();
	await expect(
		page.getByRole("heading", { name: "Receive money" }),
	).toBeVisible();
};

const receive = async (page: Page, total: string, from: string) => {
	await page.getByLabel("Total received (THB)").fill(total);
	await page.getByLabel("Allocation account").selectOption({ label: from });
	await page.getByLabel("Allocation 1 amount (THB)").fill(total);
	await page.getByRole("button", { name: "Save receipt" }).click();
};

test.describe("S2-TEST-14 / S2-F04-AC-01/02/06, S2-F05-AC-01/02 borrowing, lending and transfers", () => {
	test("borrows, lends, transfers and receives a repayment with exact balances", async ({
		page,
	}) => {
		await signIn(page);

		// S2-F04-AC-01: new borrowing into Bank from the Family loan.
		await openReceive(page);
		await receive(page, "5000.00", "Family loan (Loan taken)");
		await expect(page.getByRole("status")).toHaveText(
			"Saved transaction and verified it with a fresh history read.",
		);
		await expect(page.getByLabel("Cash account")).toContainText(
			"Bank · ฿5000.00",
		);

		// S2-F05-AC-01/02: pay 3,000 from Bank: lend 2,000 and transfer 1,000 to Wallet.
		await page.goto("/overview");
		await page
			.getByRole("link", { name: "Make a payment or record a charge" })
			.click();
		await page
			.getByLabel("Pay from or charge to")
			.selectOption({ label: "Bank (Cash / bank)" });
		await page.getByLabel("Total (THB)").fill("3000.00");
		await page
			.getByLabel("Line 1 account")
			.selectOption({ label: "Loan to Sam (Loan given)" });
		await page.getByLabel("Line 1 amount").fill("2000.00");
		await page.getByRole("button", { name: "Add line" }).click();
		await page
			.getByLabel("Line 2 account")
			.selectOption({ label: "Wallet (Cash / bank)" });
		await page.getByLabel("Line 2 amount").fill("1000.00");
		await page.getByRole("button", { name: "Save" }).click();
		await expect(page).toHaveURL(/\/overview$/);
		await expect(page.getByTestId("balance-Bank")).toHaveText("2,000.00");
		await expect(page.getByTestId("balance-Loan to Sam")).toHaveText(
			"2,000.00",
		);
		await expect(page.getByTestId("balance-Wallet")).toHaveText("1,000.00");
		await expect(page.getByTestId("balance-Family loan")).toHaveText(
			"5,000.00",
		);
		await expect(page.getByTestId("income")).toHaveText("0.00");
		await expect(page.getByTestId("expense")).toHaveText("0.00");

		// S2-F04-AC-02/06: receiving more than Sam owes is rejected and the input kept.
		await openReceive(page);
		await receive(page, "2000.01", "Loan to Sam (Loan given)");
		await expect(page.getByRole("alert")).toHaveText(
			"This would make an account balance negative.",
		);
		await expect(page.getByLabel("Total received (THB)")).toHaveValue(
			"2000.01",
		);
		await page.getByLabel("Total received (THB)").fill("500.00");
		await page.getByLabel("Allocation 1 amount (THB)").fill("500.00");
		await page.getByRole("button", { name: "Save receipt" }).click();
		await expect(page.getByRole("status")).toHaveText(
			"Saved transaction and verified it with a fresh history read.",
		);
		await expect(page.getByLabel("Cash account")).toContainText(
			"Bank · ฿2500.00",
		);

		await page.goto("/overview");
		await expect(page.getByTestId("balance-Loan to Sam")).toHaveText(
			"1,500.00",
		);
		await expect(page.getByTestId("income")).toHaveText("0.00");
	});
});
