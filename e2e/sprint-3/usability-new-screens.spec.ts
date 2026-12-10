import { expect, test } from "@playwright/test";

import { E2E_USERS } from "../fixtures";

// R11 / NFR-03: the Sprint 2 and 3 screens fit 390, 768 and 1280 px without horizontal
// overflow and their first controls are reachable by keyboard.
const bangkokToday = () =>
	new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(
		new Date(),
	);

test("NFR-03 / R11 new screens fit the target widths and support keyboard focus", async ({
	page,
	baseURL,
}) => {
	await page.goto("/login");
	await page.getByLabel("Email").fill(E2E_USERS.layout.email);
	await page.getByLabel("Password").fill(E2E_USERS.layout.password);
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(page).toHaveURL(/\/overview$/);
	const accounts = (await (await page.request.get("/api/accounts")).json()) as {
		id: string;
		name: string;
	}[];
	const id = (name: string) => accounts.find((a) => a.name === name)?.id ?? "";
	const res = await page.request.post("/api/transactions", {
		data: {
			form: "PAYMENT",
			primaryAccountId: id("Credit card"),
			date: bangkokToday(),
			total: "1200.00",
			memo: "Layout check with a reasonably long memo text",
			allocations: [
				{ accountId: id("Dining"), amount: "700.00" },
				{ accountId: id("Groceries"), amount: "500.00" },
			],
		},
		headers: { origin: baseURL ?? "" },
	});
	expect(res.status()).toBe(201);
	const txId = ((await res.json()) as { id: string }).id;
	await page.request.put(`/api/transactions/${txId}/favourite`, {
		headers: { origin: baseURL ?? "" },
	});

	const screens: [string, string, string][] = [
		["/accounts", "heading", "Accounts"],
		["/transactions", "heading", "Transaction history"],
		["/summary", "heading", "Category summary"],
		["/report", "heading", "Monthly report"],
		["/favourites", "heading", "Favourites"],
		[`/transactions/${txId}/correct`, "heading", "Correct this transaction"],
		[`/transactions/${txId}/duplicate`, "heading", "Duplicate"],
	];
	for (const width of [390, 768, 1280]) {
		await page.setViewportSize({ width, height: 900 });
		for (const [path, , heading] of screens) {
			await page.goto(path);
			await expect(
				page.getByRole("heading", { name: new RegExp(heading) }).first(),
			).toBeVisible();
			const overflows = await page.evaluate(
				() =>
					document.documentElement.scrollWidth >
					document.documentElement.clientWidth,
			);
			expect(overflows, `${path} at ${width}px`).toBe(false);
			// The first interactive control inside the page is reachable with Tab.
			await page.keyboard.press("Tab");
			const focused = await page.evaluate(
				() => document.activeElement?.tagName ?? "",
			);
			expect(["A", "BUTTON", "INPUT", "SELECT"], `${path} focus`).toContain(
				focused,
			);
		}
		// Keyboard: from the month field the button is reachable using Tab only
		// (the native month control has separate month and year segments).
		await page.goto("/report");
		await page.getByLabel("Month").focus();
		const show = page.getByRole("button", { name: "Show report" });
		for (
			let i = 0;
			i < 4 && !(await show.evaluate((e) => e === document.activeElement));
			i++
		)
			await page.keyboard.press("Tab");
		await expect(show).toBeFocused();
	}
});
