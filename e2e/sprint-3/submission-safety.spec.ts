import { expect, type Page, test } from "@playwright/test";

import { E2E_USERS } from "../fixtures";

// BR-13 for the correction (PUT) and duplicate (POST) forms: one request while pending,
// no automatic retry, and an ambiguous outcome tells the User to check history.
const AMBIGUOUS =
	"We could not confirm whether this transaction was saved. Check your history before submitting again.";

const bangkokToday = () =>
	new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(
		new Date(),
	);

async function setup(page: Page, baseURL: string | undefined) {
	await page.goto("/login");
	await page.getByLabel("Email").fill(E2E_USERS.guard.email);
	await page.getByLabel("Password").fill(E2E_USERS.guard.password);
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
			total: "100.00",
			allocations: [{ accountId: id("Dining"), amount: "100.00" }],
		},
		headers: { origin: baseURL ?? "" },
	});
	expect(res.status()).toBe(201);
	return ((await res.json()) as { id: string }).id;
}

for (const [name, method, path, button] of [
	["correction", "PUT", "correct", "Save correction"],
	["duplicate", "POST", "duplicate", "Save new transaction"],
] as const) {
	test.describe(`BR-13 / R10 ${name} form submission safety`, () => {
		test(`${name}: repeat activations send one request; an ambiguous outcome is not retried`, async ({
			page,
			baseURL,
		}) => {
			const txId = await setup(page, baseURL);
			let sent = 0;
			page.on("request", (r) => {
				if (
					r.method() === method &&
					/\/api\/transactions(\/[0-9a-f-]+)?$/.test(new URL(r.url()).pathname)
				)
					sent += 1;
			});
			const open = async () => {
				await page.goto(`/transactions/${txId}/${path}`);
				await page.getByLabel("Total (THB)").fill("100.00");
			};

			// Slow server: activate Save repeatedly while the first request is pending.
			await open();
			await page.route("**/api/transactions**", async (route) => {
				if (route.request().method() !== method) return route.continue();
				await new Promise((r) => setTimeout(r, 1500));
				await route.continue();
			});
			sent = 0;
			await page.getByRole("button", { name: button }).click();
			await expect(
				page.getByRole("button", { name: "Saving…" }),
			).toBeDisabled();
			await page
				.getByRole("button", { name: "Saving…" })
				.click({ force: true });
			await page.getByLabel("Total (THB)").press("Enter");
			await expect(page).toHaveURL(/\/overview$/);
			expect(sent).toBe(1);
			await page.unroute("**/api/transactions**");

			// Commit on the server, then drop the response: ambiguous outcome.
			await open();
			await page.route("**/api/transactions**", async (route) => {
				if (route.request().method() !== method) return route.continue();
				const committed = await route.fetch();
				expect(committed.status()).toBeLessThan(300);
				await route.abort("timedout");
			});
			sent = 0;
			await page.getByRole("button", { name: button }).click();
			await expect(page.getByRole("alert")).toHaveText(AMBIGUOUS);
			await page.waitForTimeout(1000);
			expect(sent).toBe(1);
			await expect(page.getByRole("button", { name: button })).toBeEnabled();
		});
	});
}
