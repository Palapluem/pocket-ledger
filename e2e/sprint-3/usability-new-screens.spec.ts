import { expect, test } from "@playwright/test";

import { E2E_USERS } from "../fixtures";

// R11 / NFR-03: the Sprint 2 and 3 screens fit 390, 768 and 1280 px without horizontal
// overflow and their primary actions are reachable using Tab from the page.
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
	const favourite = await page.request.put(
		`/api/transactions/${txId}/favourite`,
		{ headers: { origin: baseURL ?? "" } },
	);
	expect(favourite.status()).toBe(200);

	const screens = [
		["/accounts", /^Accounts$/, "button", "Create account"],
		["/transactions/receive", /^Receive money$/, "button", "Save receipt"],
		["/transactions", /^Transaction history$/, "button", "Apply filters"],
		["/summary", /^Category summary$/, "button", "Show summary"],
		["/report", /^Monthly report$/, "button", "Show report"],
		["/favourites", /^Favourites$/, "link", "Start new entry"],
		[
			`/transactions/${txId}/correct`,
			/^Correct this transaction$/,
			"button",
			"Save correction",
		],
		[
			`/transactions/${txId}/duplicate`,
			/^Duplicate as a new transaction$/,
			"button",
			"Save new transaction",
		],
	] as const;
	for (const width of [390, 768, 1280]) {
		await page.setViewportSize({ width, height: 900 });
		for (const [path, heading, role, name] of screens) {
			await page.goto(path);
			await expect(page.getByRole("heading", { name: heading })).toBeVisible();
			const action = page.getByRole(role, { name, exact: true });
			await expect(action).toBeEnabled();

			const overflows = await page.evaluate(
				() =>
					document.documentElement.scrollWidth >
					document.documentElement.clientWidth,
			);
			expect(overflows, `${path} at ${width}px`).toBe(false);

			for (let i = 0; i < 40; i++) {
				await page.keyboard.press("Tab");
				if (
					await action.evaluate((element) => element === document.activeElement)
				) {
					break;
				}
			}
			await expect(action, `${path} at ${width}px: ${name}`).toBeFocused();
		}
	}
});
