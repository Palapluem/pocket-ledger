import { expect, test } from "@playwright/test";

import { E2E_USERS } from "../fixtures";

const bangkokDate = (offsetDays = 0) =>
	new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(
		new Date(Date.now() + offsetDays * 86_400_000),
	);

test.describe("S2-F06-TEST-07 / S2-F06-AC-12 history filters and category summary", () => {
	test("a User filters history and reads a category summary", async ({
		page,
		baseURL,
	}) => {
		const today = bangkokDate();
		const tomorrow = bangkokDate(1);
		await page.goto("/login");
		await page.getByLabel("Email").fill(E2E_USERS.reporter.email);
		await page.getByLabel("Password").fill(E2E_USERS.reporter.password);
		await page.getByRole("button", { name: "Sign in" }).click();
		await expect(page).toHaveURL(/\/overview$/);

		// Setup through the real API in the signed-in browser context.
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
			memo: "Pay day",
			allocations: [{ accountId: id("Salary"), amount: "1000.00" }],
		});
		await save({
			form: "PAYMENT",
			total: "120.50",
			memo: "Lunch at MARKET",
			allocations: [{ accountId: id("Dining"), amount: "120.50" }],
		});
		await save({
			form: "PAYMENT",
			total: "80.25",
			memo: "Weekly groceries",
			allocations: [{ accountId: id("Groceries"), amount: "80.25" }],
		});

		await page.goto("/transactions");
		const rows = page.getByRole("table").locator("tbody tr");
		await expect(rows).toHaveCount(3);

		await page.getByLabel("Memo contains").fill("market");
		await page.getByRole("button", { name: "Apply filters" }).click();
		await expect(rows).toHaveCount(1);
		await expect(rows.first()).toContainText("฿120.50");

		await page.getByLabel("Memo contains").fill("");
		await page.getByLabel("Type").selectOption({ label: "Receive" });
		await page.getByRole("button", { name: "Apply filters" }).click();
		await expect(rows).toHaveCount(1);
		await expect(rows.first()).toContainText("฿1000.00");

		await page.getByRole("button", { name: "Clear filters" }).click();
		await expect(rows).toHaveCount(3);

		await page.getByLabel("From", { exact: true }).fill(tomorrow);
		await page.getByLabel("To", { exact: true }).fill(today);
		await page.getByRole("button", { name: "Apply filters" }).click();
		await expect(page.getByRole("alert")).toContainText("on or before");
		await expect(page.getByRole("table")).toHaveCount(0);

		await page.getByRole("link", { name: "Category summary" }).click();
		await expect(page).toHaveURL(/\/summary$/);
		await page.getByLabel("From", { exact: true }).fill(today);
		await page.getByLabel("To", { exact: true }).fill(today);
		await page.getByRole("button", { name: "Show summary" }).click();
		const income = page.getByRole("table", { name: "Income by account" });
		const expense = page.getByRole("table", { name: "Expense by account" });
		await expect(
			income.getByRole("row", { name: "Salary ฿1,000.00" }),
		).toBeVisible();
		await expect(
			income.getByRole("row", { name: "Total ฿1,000.00" }),
		).toBeVisible();
		await expect(
			expense.getByRole("row", { name: "Dining ฿120.50" }),
		).toBeVisible();
		await expect(
			expense.getByRole("row", { name: "Groceries ฿80.25" }),
		).toBeVisible();
		await expect(
			expense.getByRole("row", { name: "Total ฿200.75" }),
		).toBeVisible();
	});
});

test.describe("S2-F06-TEST-08 / S2-F06-AC-13 stale detail responses", () => {
	const signInAndSeed = async (
		page: import("@playwright/test").Page,
		baseURL: string | undefined,
	) => {
		await page.goto("/login");
		await page.getByLabel("Email").fill(E2E_USERS.reporter.email);
		await page.getByLabel("Password").fill(E2E_USERS.reporter.password);
		await page.getByRole("button", { name: "Sign in" }).click();
		await expect(page).toHaveURL(/\/overview$/);
		const accounts = (await (
			await page.request.get("/api/accounts")
		).json()) as { id: string; name: string }[];
		const id = (name: string) =>
			accounts.find((a) => a.name === name)?.id ?? "";
		const run = `${Date.now()}`;
		const saved: Record<string, string> = {};
		for (const [name, total] of [
			["alpha", "11.11"],
			["bravo", "22.22"],
		] as const) {
			const memo = `Stale ${name} ${run}`;
			const res = await page.request.post("/api/transactions", {
				data: {
					date: bangkokDate(),
					primaryAccountId: id("Bank"),
					form: "PAYMENT",
					total,
					memo,
					allocations: [{ accountId: id("Dining"), amount: total }],
				},
				headers: { origin: baseURL ?? "" },
			});
			expect(res.status()).toBe(201);
			saved[name] = ((await res.json()) as { id: string }).id;
		}
		return { ids: saved, run };
	};

	test("a detail response that started before a filter change is ignored", async ({
		page,
		baseURL,
	}) => {
		const { ids, run } = await signInAndSeed(page, baseURL);
		let release: () => void = () => {};
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		await page.route(`**/api/transactions/${ids.alpha}`, async (r) => {
			await gate;
			await r.continue();
		});

		await page.goto("/transactions");
		const rows = page.getByRole("table").locator("tbody tr");
		const alphaRow = rows.filter({ hasText: `Stale alpha ${run}` });
		await alphaRow.getByRole("button", { name: /^View / }).click();

		await page.getByLabel("Memo contains").fill(`stale bravo ${run}`);
		await page.getByRole("button", { name: "Apply filters" }).click();
		await expect(rows).toHaveCount(1);
		await expect(rows.first()).toContainText("฿22.22");

		release();
		await page.waitForTimeout(500);
		await expect(page.getByText("Transaction detail")).toHaveCount(0);
		await expect(page.getByText(`Stale alpha ${run}`)).toHaveCount(0);
		await expect(page.getByRole("alert")).toHaveCount(0);
	});

	test("the latest detail request wins when an older one resolves last", async ({
		page,
		baseURL,
	}) => {
		const { ids, run } = await signInAndSeed(page, baseURL);
		let release: () => void = () => {};
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		await page.route(`**/api/transactions/${ids.alpha}`, async (r) => {
			await gate;
			await r.continue();
		});

		await page.goto("/transactions");
		const rows = page.getByRole("table").locator("tbody tr");
		await rows
			.filter({ hasText: `Stale alpha ${run}` })
			.getByRole("button", { name: /^View / })
			.click();
		await rows
			.filter({ hasText: `Stale bravo ${run}` })
			.getByRole("button", { name: /^View / })
			.click();
		const detail = page.getByRole("article");
		await expect(detail).toContainText("฿22.22");

		release();
		await page.waitForTimeout(500);
		await expect(detail).toContainText("฿22.22");
		await expect(detail).not.toContainText("฿11.11");
	});
});
