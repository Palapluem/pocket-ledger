import { expect, test } from "@playwright/test";

import { E2E_USERS } from "../fixtures";

const bangkokDate = () =>
	new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(
		new Date(),
	);

test.describe("TEST-S3-R-04 / AC-S3-R-04 monthly report", () => {
	test("a User reads the report, an empty month and a safe failure state", async ({
		page,
		baseURL,
	}) => {
		const today = bangkokDate();
		await page.goto("/login");
		await page.getByLabel("Email").fill(E2E_USERS.monthly.email);
		await page.getByLabel("Password").fill(E2E_USERS.monthly.password);
		await page.getByRole("button", { name: "Sign in" }).click();
		await expect(page).toHaveURL(/\/overview$/);

		const accounts = (await (
			await page.request.get("/api/accounts")
		).json()) as { id: string; name: string }[];
		const id = (name: string) =>
			accounts.find((a) => a.name === name)?.id ?? "";
		const save = async (body: Record<string, unknown>) => {
			const res = await page.request.post("/api/transactions", {
				data: { date: today, primaryAccountId: id("Bank"), ...body },
				headers: { origin: baseURL ?? "" },
			});
			expect(res.status()).toBe(201);
		};
		await save({
			form: "RECEIVE",
			total: "1000.00",
			allocations: [{ accountId: id("Salary"), amount: "1000.00" }],
		});
		await save({
			form: "PAYMENT",
			total: "120.50",
			allocations: [{ accountId: id("Dining"), amount: "120.50" }],
		});

		await page.getByRole("link", { name: "Monthly report" }).click();
		await expect(page).toHaveURL(/\/report$/);
		await page.getByRole("button", { name: "Show report" }).click();
		await expect(page.getByTestId("report-income")).toHaveText("1,000.00");
		await expect(page.getByTestId("report-expense")).toHaveText("120.50");
		await expect(page.getByTestId("report-net")).toHaveText("879.50");
		await expect(
			page.getByRole("table", { name: "Expense by account" }),
		).toContainText("Dining");

		// An earlier month without activity shows the empty state.
		await page.getByLabel("Month").fill("2020-01");
		await page.getByRole("button", { name: "Show report" }).click();
		await expect(page.getByTestId("report-net")).toHaveText("0.00");
		await expect(
			page.getByText("No activity this month.").first(),
		).toBeVisible();

		// A failed load is reported safely and shows no stale numbers.
		await page.route("**/api/reports/monthly*", (route) => route.abort());
		await page.getByRole("button", { name: "Show report" }).click();
		await expect(page.getByRole("alert")).toContainText("could not be loaded");
		await expect(page.getByTestId("report-net")).toHaveCount(0);
	});
});
