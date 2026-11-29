import { beforeEach, describe, expect, test } from "bun:test";

import {
	cardCharge,
	financeFixture,
	repayment,
	salary,
} from "./finance-helpers";

// Sprint 3 F-08 editable duplicate (FR-12); contract docs/sprints/sprint-3/contract.md.
// A duplicate is built from the owner's GET detail and saved through the normal POST, so
// these tests fix the server-side guarantees the browser flow relies on. Expected values
// are written by hand from the Sprint 1 independent fixture.

let f: Awaited<ReturnType<typeof financeFixture>>;
let alice: string;
let chargeId: string;

type Tx = {
	id: string;
	form: "PAYMENT" | "RECEIVE";
	primaryAccountId: string;
	date: string;
	total: string;
	memo: string | null;
	createdAt: string;
	correctedAt: string | null;
	allocations: { accountId: string; amount: string }[];
};

const send = (path: string, cookie = alice) => f.send("GET", path, { cookie });
const detail = async (id: string) =>
	(await (await send(`/api/transactions/${id}`)).json()) as Tx;
const postTx = (body: unknown, cookie = alice) =>
	f.send("POST", "/api/transactions", { body, cookie });

/** What the duplicate form sends: the saved values, an optional edit, the given date. */
const draftFrom = (t: Tx, date: string, edit: Partial<Tx> = {}) => ({
	form: t.form,
	primaryAccountId: t.primaryAccountId,
	date,
	total: t.total,
	allocations: t.allocations,
	...(t.memo ? { memo: t.memo } : {}),
	...edit,
});

beforeEach(async () => {
	f = await financeFixture();
	alice = await f.login("userA");
	await f.setOpening(f.accounts.userA.Bank, 1_000_000n);
	const a = f.accounts.userA;
	await postTx(salary(a));
	const charge = await postTx(cardCharge(a, { memo: "Weekly shop" }));
	chargeId = ((await charge.json()) as Tx).id;
	await postTx(repayment(a));
});

describe("TEST-F08-01 / AC-F08-01 a saved duplicate is a new transaction", () => {
	test("creates a new ID with the edited values and leaves the original unchanged", async () => {
		const a = f.accounts.userA;
		const original = await detail(chargeId);
		const res = await postTx(
			draftFrom(original, "2026-11-06", {
				total: "1000.00",
				allocations: [
					{ accountId: a.Dining, amount: "700.00" },
					{ accountId: a.Groceries, amount: "300.00" },
				],
			}),
		);
		expect(res.status).toBe(201);
		const copy = (await res.json()) as Tx;
		expect(copy.id).not.toBe(original.id);
		expect(copy).toMatchObject({
			form: "PAYMENT",
			primaryAccountId: a["Credit card"],
			date: "2026-11-06",
			total: "1000.00",
			memo: "Weekly shop",
			correctedAt: null,
		});
		// createdAt is stored to the second, so equality with the original is possible.
		expect(Number.isNaN(Date.parse(copy.createdAt))).toBe(false);

		expect(await detail(chargeId)).toEqual(original);
		expect(await f.balances(alice)).toMatchObject({
			"Credit card": "1700.00",
			Dining: "1400.00",
			Groceries: "800.00",
			Bank: "29500.00",
		});
		const summary = await (await send("/api/summary")).json();
		expect(summary).toMatchObject({ income: "20000.00", expense: "2200.00" });
		expect(await f.counts()).toEqual({ transactions: 4, lines: 6 });
	});
});

describe("TEST-F08-02 / AC-F08-02 a duplicate is revalidated at save time", () => {
	test("limit, balance, sum and date rules reject a duplicate without effect", async () => {
		const a = f.accounts.userA;
		const original = await detail(chargeId);
		const limit = await f.send(
			"PUT",
			`/api/accounts/${a["Credit card"]}/payment-limit`,
			{ body: { paymentLimit: "1000.00" }, cookie: alice },
		);
		expect(limit.status).toBe(200);
		const beforeBalances = await f.balances(alice);
		const beforeCounts = await f.counts();

		const rejected: [unknown, string][] = [
			[draftFrom(original, "2026-11-06"), "PAYMENT_LIMIT_EXCEEDED"],
			[
				draftFrom(original, "2026-11-06", {
					total: "1000.00",
					allocations: [
						{ accountId: a.Dining, amount: "700.00" },
						{ accountId: a.Groceries, amount: "400.00" },
					],
				}),
				"ALLOCATION_MISMATCH",
			],
			[
				draftFrom(original, "2026-10-31", {
					total: "1000.00",
					allocations: [{ accountId: a.Dining, amount: "1000.00" }],
				}),
				"INVALID_DATE",
			],
		];
		for (const [body, code] of rejected) {
			const res = await postTx(body);
			expect({ status: res.status, body: await res.json() }).toMatchObject({
				status: 422,
				body: { code },
			});
			expect(await f.counts()).toEqual(beforeCounts);
			expect(await f.balances(alice)).toEqual(beforeBalances);
		}
		expect(await detail(chargeId)).toEqual(original);
	});

	test("duplicating a bank payment that no longer fits the balance is INSUFFICIENT_BALANCE", async () => {
		const a = f.accounts.userA;
		const big = await postTx({
			form: "PAYMENT",
			primaryAccountId: a.Bank,
			date: "2026-11-05",
			total: "25000.00",
			allocations: [{ accountId: a.Groceries, amount: "25000.00" }],
		});
		expect(big.status).toBe(201);
		const original = (await big.json()) as Tx;
		const before = await f.counts();
		const res = await postTx(draftFrom(original, "2026-11-06"));
		expect(res.status).toBe(422);
		expect(await res.json()).toMatchObject({ code: "INSUFFICIENT_BALANCE" });
		expect(await f.counts()).toEqual(before);
		expect((await f.balances(alice)).Bank).toBe("4500.00");
	});
});

describe("TEST-F08-03 / AC-F08-03 only the owner can read the original", () => {
	test("another User, an Administrator, anonymous and unknown IDs cannot read it", async () => {
		const path = `/api/transactions/${chargeId}`;
		const bob = await send(path, await f.login("userB"));
		expect(bob.status).toBe(404);
		const bobText = await bob.text();
		expect(bobText).not.toContain("Weekly shop");
		expect(bobText).not.toContain("1200");

		const admin = await send(path, await f.login("admin"));
		expect(admin.status).toBe(403);
		const anonymous = await send(path, "");
		expect(anonymous.status).toBe(401);
		const unknown = await send(
			"/api/transactions/0b7d2f0e-0000-4000-8000-000000000000",
		);
		expect(unknown.status).toBe(404);
	});
});
