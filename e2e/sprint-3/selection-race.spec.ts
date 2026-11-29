import { expect, type Page, type Response, test } from "@playwright/test";

import { E2E_USERS } from "../fixtures";

// Sprint 3 F-08 review fix (PR #66); contract docs/sprints/sprint-3/contract.md.
// A late response for transaction A must not replace a detail the User has since moved to B,
// so Correct and Duplicate keep targeting the record on screen.

const CARD = "Credit card (Loan taken / card)";
const DINING = "Dining (Expense)";

type Row = { id: string; total: string };

const signIn = async (page: Page) => {
	await page.goto("/login");
	await page.getByLabel("Email").fill(E2E_USERS.selector.email);
	await page.getByLabel("Password").fill(E2E_USERS.selector.password);
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(page).toHaveURL(/\/overview$/);
};

const recordCharge = async (page: Page, total: string) => {
	await page.goto("/overview");
	await page
		.getByRole("link", { name: "Make a payment or record a charge" })
		.click();
	await page.getByLabel("Pay from or charge to").selectOption({ label: CARD });
	await page.getByLabel("Total (THB)").fill(total);
	await page.getByLabel("Line 1 account").selectOption({ label: DINING });
	await page.getByLabel("Line 1 amount").fill(total);
	await page.getByRole("button", { name: "Save" }).click();
	await expect(page).toHaveURL(/\/overview$/);
};

/** Opens the history page and returns the saved charges with totals aTotal (A) and bTotal (B). */
const openHistory = async (page: Page, aTotal: string, bTotal: string) => {
	await page.goto("/transactions");
	// Read the saved list directly: a navigation can evict the page's own response body.
	const rows = (await (
		await page.request.get("/api/transactions")
	).json()) as Row[];
	const a = rows.find((r) => r.total === aTotal);
	const b = rows.find((r) => r.total === bTotal);
	if (!a || !b) throw new Error("The fixture charges are not listed.");
	return { a, b };
};

const viewButton = (page: Page, total: string) =>
	page
		.getByRole("row", { name: new RegExp(`฿${total.replace(".", "\\.")}`) })
		.getByRole("button");

/** Holds requests with this method and path until the returned release() is called. */
const hold = async (page: Page, method: string, pathname: string) => {
	let release: () => void = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route(
		(url) => url.pathname === pathname,
		async (route) => {
			if (route.request().method() !== method) return route.fallback();
			await gate;
			await route.continue();
		},
	);
	return () => release();
};

/**
 * Lets requests with this method and path reach the server at once but holds their responses
 * until release() is called, so the page receives what the server read at request time.
 */
const holdResponse = async (page: Page, method: string, pathname: string) => {
	let release: () => void = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route(
		(url) => url.pathname === pathname,
		async (route) => {
			if (route.request().method() !== method) return route.fallback();
			const response = await route.fetch();
			await gate;
			await route.fulfill({ response });
		},
	);
	return () => release();
};

/** Like holdResponse, but only the first matching request is held; later ones pass through. */
const holdFirstResponse = async (
	page: Page,
	method: string,
	pathname: string,
) => {
	let release: () => void = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	let taken = false;
	await page.route(
		(url) => url.pathname === pathname,
		async (route) => {
			if (route.request().method() !== method || taken) return route.fallback();
			taken = true;
			const response = await route.fetch();
			await gate;
			await route.fulfill({ response });
		},
	);
	return () => release();
};

/** Waits until the page has read a released response body and rendered at least twice. */
const settle = async (page: Page, response: Response) => {
	await response.finished();
	await page.evaluate(
		() =>
			new Promise<void>((resolve) =>
				requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
			),
	);
};

test.describe("TEST-F08-15 / AC-F08-15 delayed responses keep the current selection", () => {
	test.beforeEach(async ({ page }) => {
		await signIn(page);
	});

	test("a late favourite response for A does not replace B; Correct and Duplicate target B", async ({
		page,
	}) => {
		await recordCharge(page, "250.00");
		await recordCharge(page, "400.00");
		const { a, b } = await openHistory(page, "250.00", "400.00");
		const detail = page.getByRole("article", { name: "Transaction detail" });

		await viewButton(page, "250.00").click();
		await expect(detail).toContainText("฿250.00");

		const release = await hold(
			page,
			"PUT",
			`/api/transactions/${a.id}/favourite`,
		);
		const favourited = page.waitForResponse(
			(r) =>
				new URL(r.url()).pathname === `/api/transactions/${a.id}/favourite`,
		);
		await detail.getByRole("button", { name: "Mark as favourite" }).click();

		// While A's favourite request is pending, the User selects B.
		await viewButton(page, "400.00").click();
		await expect(detail).toContainText("฿400.00");

		release();
		expect((await favourited).status()).toBe(200);
		const toggle = detail.getByRole("button", {
			name: /Mark as favourite|Remove from favourites/,
		});
		await expect(toggle).toBeEnabled();

		await expect(detail).toContainText("฿400.00");
		await expect(detail).not.toContainText("฿250.00");
		await expect(toggle).toHaveText("Mark as favourite");
		await expect(
			detail.getByRole("link", { name: "Correct this transaction" }),
		).toHaveAttribute("href", `/transactions/${b.id}/correct`);
		await expect(
			detail.getByRole("link", { name: "Duplicate as new transaction" }),
		).toHaveAttribute("href", `/transactions/${b.id}/duplicate`);

		// A's favourite was still saved.
		await page.getByRole("link", { name: "Favourites" }).click();
		const list = page.getByRole("list", { name: "Favourite transactions" });
		await expect(list.getByRole("listitem")).toHaveCount(1);
		await expect(list).toContainText("฿250.00");

		// Duplicate from the history detail opens B's values.
		await page.goto("/transactions");
		await viewButton(page, "400.00").click();
		await detail
			.getByRole("link", { name: "Duplicate as new transaction" })
			.click();
		await expect(page).toHaveURL(
			new RegExp(`/transactions/${b.id}/duplicate$`),
		);
		await expect(page.getByLabel("Total (THB)")).toHaveValue("400.00");
	});

	test("a late detail response for A does not replace B", async ({ page }) => {
		await recordCharge(page, "260.00");
		await recordCharge(page, "410.00");
		const { a, b } = await openHistory(page, "260.00", "410.00");
		const detail = page.getByRole("article", { name: "Transaction detail" });

		const release = await hold(page, "GET", `/api/transactions/${a.id}`);
		const loadedA = page.waitForResponse(
			(r) => new URL(r.url()).pathname === `/api/transactions/${a.id}`,
		);
		await viewButton(page, "260.00").click();
		await viewButton(page, "410.00").click();
		await expect(detail).toContainText("฿410.00");

		release();
		const responseA = await loadedA;
		expect(responseA.status()).toBe(200);
		await settle(page, responseA);

		await expect(detail).toContainText("฿410.00");
		await expect(detail).not.toContainText("฿260.00");
		await expect(
			detail.getByRole("link", { name: "Correct this transaction" }),
		).toHaveAttribute("href", `/transactions/${b.id}/correct`);
	});

	test("TEST-F08-18 an older detail response for A does not overwrite A's updated favourite", async ({
		page,
	}) => {
		await recordCharge(page, "270.00");
		await recordCharge(page, "420.00");
		const { a } = await openHistory(page, "270.00", "420.00");
		const detail = page.getByRole("article", { name: "Transaction detail" });

		// Open A once so the favourite button is available, then hold the next detail GET.
		await viewButton(page, "270.00").click();
		await expect(detail).toContainText("฿270.00");
		const release = await holdResponse(
			page,
			"GET",
			`/api/transactions/${a.id}`,
		);
		const loadedA = page.waitForResponse(
			(r) =>
				new URL(r.url()).pathname === `/api/transactions/${a.id}` &&
				r.request().method() === "GET",
		);
		await viewButton(page, "270.00").click();

		// While that older GET is pending, mark A as a favourite; the PUT succeeds.
		const favourited = page.waitForResponse(
			(r) =>
				new URL(r.url()).pathname === `/api/transactions/${a.id}/favourite`,
		);
		await detail.getByRole("button", { name: "Mark as favourite" }).click();
		expect((await favourited).status()).toBe(200);
		const toggle = detail.getByRole("button", {
			name: /Mark as favourite|Remove from favourites/,
		});
		await expect(toggle).toHaveText("Remove from favourites");

		// The older GET (read before the update) now arrives.
		release();
		const responseA = await loadedA;
		expect(responseA.status()).toBe(200);
		await settle(page, responseA);

		await expect(detail).toContainText("฿270.00");
		await expect(toggle).toHaveText("Remove from favourites");
	});

	test("TEST-F08-19 a delayed favourite response does not replace a newer read of the same transaction", async ({
		page,
	}) => {
		await recordCharge(page, "280.00");
		await recordCharge(page, "430.00");
		const { a } = await openHistory(page, "280.00", "430.00");
		const detail = page.getByRole("article", { name: "Transaction detail" });

		await viewButton(page, "280.00").click();
		await expect(detail).toContainText("฿280.00");

		// The favourite PUT reaches the server and commits, but its response is held. It carries
		// A as it was then, with no memo.
		const release = await holdResponse(
			page,
			"PUT",
			`/api/transactions/${a.id}/favourite`,
		);
		const favourited = page.waitForResponse(
			(r) =>
				new URL(r.url()).pathname === `/api/transactions/${a.id}/favourite`,
		);
		await detail.getByRole("button", { name: "Mark as favourite" }).click();

		// Meanwhile A is corrected through the API (new memo) and the User opens A again, so a
		// newer detail read lands with the fresh fields.
		const current = (await (
			await page.request.get(`/api/transactions/${a.id}`)
		).json()) as {
			form: string;
			primaryAccountId: string;
			date: string;
			total: string;
			allocations: { accountId: string; amount: string }[];
		};
		const corrected = await page.request.put(`/api/transactions/${a.id}`, {
			headers: { Origin: new URL(page.url()).origin },
			data: {
				form: current.form,
				primaryAccountId: current.primaryAccountId,
				date: current.date,
				total: current.total,
				allocations: current.allocations.map(({ accountId, amount }) => ({
					accountId,
					amount,
				})),
				memo: "Corrected memo",
			},
		});
		expect(corrected.status()).toBe(200);
		const reread = page.waitForResponse(
			(r) =>
				new URL(r.url()).pathname === `/api/transactions/${a.id}` &&
				r.request().method() === "GET",
		);
		await viewButton(page, "280.00").click();
		await settle(page, await reread);
		await expect(detail).toContainText("Corrected memo");

		// The old favourite response is released after the newer read.
		release();
		expect((await favourited).status()).toBe(200);
		await expect(
			detail.getByRole("button", { name: /Mark as favourite|Remove from/ }),
		).toBeEnabled();

		await expect(detail).toContainText("Corrected memo");
		await expect(
			detail.getByRole("button", {
				name: /Mark as favourite|Remove from favourites/,
			}),
		).toHaveText("Remove from favourites");
	});

	test("TEST-F08-20 a delayed favourite response does not put a stale row back in the history list", async ({
		page,
	}) => {
		await recordCharge(page, "290.00");
		await recordCharge(page, "440.00");
		const { a } = await openHistory(page, "290.00", "440.00");
		const detail = page.getByRole("article", { name: "Transaction detail" });

		await viewButton(page, "290.00").click();
		await expect(detail).toContainText("฿290.00");

		// The favourite PUT commits, but its response (A as it was: 290.00, no memo) is held.
		const release = await holdResponse(
			page,
			"PUT",
			`/api/transactions/${a.id}/favourite`,
		);
		const favourited = page.waitForResponse(
			(r) =>
				new URL(r.url()).pathname === `/api/transactions/${a.id}/favourite`,
		);
		await detail.getByRole("button", { name: "Mark as favourite" }).click();

		// A is corrected through the API (new total and memo) ...
		const current = (await (
			await page.request.get(`/api/transactions/${a.id}`)
		).json()) as {
			form: string;
			primaryAccountId: string;
			date: string;
			allocations: { accountId: string }[];
		};
		const corrected = await page.request.put(`/api/transactions/${a.id}`, {
			headers: { Origin: new URL(page.url()).origin },
			data: {
				form: current.form,
				primaryAccountId: current.primaryAccountId,
				date: current.date,
				total: "295.00",
				allocations: [
					{ accountId: current.allocations[0]?.accountId, amount: "295.00" },
				],
				memo: "List memo",
			},
		});
		expect(corrected.status()).toBe(200);

		// ... and a newer list read shows the corrected row.
		const relisted = page.waitForResponse(
			(r) =>
				new URL(r.url()).pathname === "/api/transactions" &&
				r.request().method() === "GET",
		);
		await page.getByRole("button", { name: "Apply filters" }).click();
		await settle(page, await relisted);
		const row = page.getByRole("row", { name: /฿295\.00/ });
		await expect(row).toContainText("List memo");

		// The old favourite response is released after the newer list read.
		release();
		expect((await favourited).status()).toBe(200);
		await expect(
			page.getByRole("button", { name: "Mark as favourite" }),
		).toHaveCount(0);
		await settle(page, await favourited);

		await expect(row).toContainText("List memo");
		await expect(page.getByRole("row", { name: /฿290\.00/ })).toHaveCount(0);
	});

	test("TEST-F08-21 an in-flight filter read that captured the old row cannot repopulate it after the favourite refresh", async ({
		page,
	}) => {
		await recordCharge(page, "300.00");
		await recordCharge(page, "450.00");
		const { a } = await openHistory(page, "300.00", "450.00");
		const detail = page.getByRole("article", { name: "Transaction detail" });

		await viewButton(page, "300.00").click();
		await expect(detail).toContainText("฿300.00");

		// The favourite PUT commits, but its response is held.
		const releasePut = await holdResponse(
			page,
			"PUT",
			`/api/transactions/${a.id}/favourite`,
		);
		const favourited = page.waitForResponse(
			(r) =>
				new URL(r.url()).pathname === `/api/transactions/${a.id}/favourite`,
		);
		await detail.getByRole("button", { name: "Mark as favourite" }).click();

		// A filter read is issued now: it captures A as it is (300.00, no memo) and stays in
		// flight; the list is cleared while it loads.
		const releaseFilter = await holdFirstResponse(
			page,
			"GET",
			"/api/transactions",
		);
		const filtered = page.waitForResponse(
			(r) =>
				new URL(r.url()).pathname === "/api/transactions" &&
				r.request().method() === "GET",
		);
		await page.getByRole("button", { name: "Apply filters" }).click();

		// A is then corrected through the API.
		const current = (await (
			await page.request.get(`/api/transactions/${a.id}`)
		).json()) as {
			form: string;
			primaryAccountId: string;
			date: string;
			allocations: { accountId: string }[];
		};
		const corrected = await page.request.put(`/api/transactions/${a.id}`, {
			headers: { Origin: new URL(page.url()).origin },
			data: {
				form: current.form,
				primaryAccountId: current.primaryAccountId,
				date: current.date,
				total: "305.00",
				allocations: [
					{ accountId: current.allocations[0]?.accountId, amount: "305.00" },
				],
				memo: "Refreshed memo",
			},
		});
		expect(corrected.status()).toBe(200);

		// The favourite response arrives; the page refreshes the list and shows the fresh row.
		releasePut();
		expect((await favourited).status()).toBe(200);
		const row = page.getByRole("row", { name: /฿305\.00/ });
		await expect(row).toContainText("Refreshed memo");

		// The old filter read is released last and must be dropped.
		releaseFilter();
		await settle(page, await filtered);
		await expect(row).toContainText("Refreshed memo");
		await expect(page.getByRole("row", { name: /฿300\.00/ })).toHaveCount(0);
	});
});
