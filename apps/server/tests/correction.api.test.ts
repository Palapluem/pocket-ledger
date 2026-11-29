import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { type AccountType, schema } from "@pocket-ledger/db";
import { eq, sql } from "drizzle-orm";

import {
	cardCharge,
	financeFixture,
	OPENING_DATE,
	repayment,
	salary,
} from "./finance-helpers";
import { FIXTURE } from "./helpers";

// Sprint 2 F-07 (D-09): in-place correction through PUT /api/transactions/:id.
// Contract: docs/sprints/sprint-2/f07-transaction-correction.md. Expected values are
// written by hand from the Sprint 1 independent fixture, never computed by product code.

let f: Awaited<ReturnType<typeof financeFixture>>;
let alice: string;
let ids: { salary: string; charge: string; repayment: string };

type Tx = {
	id: string;
	form: string;
	primaryAccountId: string;
	date: string;
	total: string;
	memo: string | null;
	createdAt: string;
	correctedAt: string | null;
	favouritedAt?: string | null;
	allocations: { accountId: string; amount: string }[];
};

const post = async (body: unknown, cookie = alice) => {
	const res = await f.send("POST", "/api/transactions", { body, cookie });
	expect(res.status).toBe(201);
	return (await res.json()) as Tx;
};
const correct = (id: string, body: unknown, cookie = alice) =>
	f.send("PUT", `/api/transactions/${id}`, { body, cookie });
const detail = async (id: string, cookie = alice) =>
	(await (
		await f.send("GET", `/api/transactions/${id}`, { cookie })
	).json()) as Tx;

/** Fresh API detail, balances and database counts: "unchanged" compares all three. */
const snapshot = async (id: string, cookie = alice) => ({
	detail: await detail(id, cookie),
	balances: await f.balances(cookie),
	counts: await f.counts(),
});

const bangkokToday = () =>
	new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(
		new Date(),
	);
const tomorrow = () => {
	const d = new Date(`${bangkokToday()}T00:00:00.000Z`);
	d.setUTCDate(d.getUTCDate() + 1);
	return d.toISOString().slice(0, 10);
};

beforeEach(async () => {
	f = await financeFixture();
	alice = await f.login("userA");
	await f.setOpening(f.accounts.userA.Bank, 1_000_000n);
	const a = f.accounts.userA;
	ids = {
		salary: (await post(salary(a))).id,
		charge: (await post(cardCharge(a))).id,
		repayment: (await post(repayment(a))).id,
	};
});

describe("TEST-F07-01 / AC-F07-01 correcting total, split, date and memo", () => {
	test("keeps the ID and createdAt, records correctedAt and replaces the original effect", async () => {
		const a = f.accounts.userA;
		const before = await detail(ids.charge);
		expect(before.correctedAt).toBeNull();

		const res = await correct(
			ids.charge,
			cardCharge(a, {
				date: "2026-11-05",
				total: "1500.00",
				memo: "Corrected receipt",
				allocations: [
					{ accountId: a.Dining, amount: "900.00" },
					{ accountId: a.Groceries, amount: "600.00" },
				],
			}),
		);
		expect(res.status).toBe(200);
		const body = (await res.json()) as Tx;
		expect(body).toMatchObject({
			id: ids.charge,
			form: "PAYMENT",
			primaryAccountId: a["Credit card"],
			date: "2026-11-05",
			total: "1500.00",
			memo: "Corrected receipt",
			createdAt: before.createdAt,
			allocations: [
				{ accountId: a.Dining, amount: "900.00" },
				{ accountId: a.Groceries, amount: "600.00" },
			],
		});
		expect(typeof body.correctedAt).toBe("string");
		expect(Number.isNaN(Date.parse(body.correctedAt as string))).toBe(false);

		// A fresh read returns exactly the corrected record.
		expect(await detail(ids.charge)).toEqual(body);
		expect(await f.balances(alice)).toMatchObject({
			Bank: "29500.00",
			"Credit card": "1000.00",
			Dining: "900.00",
			Groceries: "600.00",
			Salary: "20000.00",
		});
		const summary = await (
			await f.send("GET", "/api/summary", { cookie: alice })
		).json();
		expect(summary).toMatchObject({ income: "20000.00", expense: "1500.00" });
		expect(await f.counts()).toEqual({ transactions: 3, lines: 4 });

		// History keeps one entry per transaction, ordered by the corrected date.
		const history = (await (
			await f.send("GET", "/api/transactions", { cookie: alice })
		).json()) as Tx[];
		expect(history.map((t) => t.id)).toEqual([
			ids.charge,
			ids.repayment,
			ids.salary,
		]);
		expect(history[0]?.correctedAt).toBe(body.correctedAt);
		expect(history[1]?.correctedAt).toBeNull();
	});

	test("an omitted memo clears the saved memo", async () => {
		const a = f.accounts.userA;
		const withMemo = await correct(
			ids.charge,
			cardCharge(a, { memo: "first" }),
		);
		expect(withMemo.status).toBe(200);
		const cleared = await correct(ids.charge, cardCharge(a));
		expect(cleared.status).toBe(200);
		expect((await detail(ids.charge)).memo).toBeNull();
	});
});

describe("TEST-F07-02 / AC-F07-02 changing accounts replaces the lines", () => {
	test("a single-line correction leaves exactly one line and removes the old account's effect", async () => {
		const a = f.accounts.userA;
		const res = await correct(
			ids.charge,
			cardCharge(a, {
				allocations: [{ accountId: a.Dining, amount: "1200.00" }],
			}),
		);
		expect(res.status).toBe(200);
		expect((await detail(ids.charge)).allocations).toEqual([
			{ accountId: a.Dining, amount: "1200.00" },
		]);
		expect(await f.balances(alice)).toMatchObject({
			Dining: "1200.00",
			Groceries: "0.00",
			"Credit card": "700.00",
		});
		expect(await f.counts()).toEqual({ transactions: 3, lines: 3 });
	});

	test("moving the primary account removes its effect from the old account", async () => {
		const a = f.accounts.userA;
		const repaid = await correct(ids.repayment, {
			...repayment(a),
			allocations: [{ accountId: a.Dining, amount: "500.00" }],
		});
		expect(repaid.status).toBe(200);
		const moved = await correct(
			ids.charge,
			cardCharge(a, { primaryAccountId: a.Bank }),
		);
		expect(moved.status).toBe(200);
		expect(await f.balances(alice)).toMatchObject({
			Bank: "28300.00",
			"Credit card": "0.00",
			Dining: "1200.00",
			Groceries: "500.00",
		});
		const summary = await (
			await f.send("GET", "/api/summary", { cookie: alice })
		).json();
		expect(summary).toMatchObject({ expense: "1700.00" });
		expect(await f.counts()).toEqual({ transactions: 3, lines: 4 });
	});
});

describe("TEST-F07-03 / AC-F07-03 D-03 rule failures change nothing", () => {
	test("each invalid correction returns the POST code and leaves the record unchanged", async () => {
		const a = f.accounts.userA;
		const before = await snapshot(ids.charge);
		const cases: [unknown, number, string, string?][] = [
			[
				cardCharge(a, {
					allocations: [
						{ accountId: a.Dining, amount: "700.00" },
						{ accountId: a.Groceries, amount: "400.00" },
					],
				}),
				422,
				"ALLOCATION_MISMATCH",
			],
			[
				cardCharge(a, {
					allocations: [
						{ accountId: a.Dining, amount: "600.00" },
						{ accountId: a.Dining, amount: "600.00" },
					],
				}),
				422,
				"INVALID_ALLOCATION",
			],
			[
				cardCharge(a, {
					allocations: [
						{ accountId: a.Dining, amount: "700.00" },
						{ accountId: a["Credit card"], amount: "500.00" },
					],
				}),
				422,
				"INVALID_ALLOCATION",
			],
			[
				cardCharge(a, {
					allocations: [
						{ accountId: a.Dining, amount: "700.00" },
						{ accountId: a.Salary, amount: "500.00" },
					],
				}),
				422,
				"INCOMPATIBLE_ACCOUNT",
			],
			[
				cardCharge(a, { primaryAccountId: a.Salary }),
				422,
				"INCOMPATIBLE_ACCOUNT",
			],
			[cardCharge(a, { total: "12.345" }), 400, "INVALID_INPUT", "total"],
			[42, 400, "INVALID_INPUT", "form"],
		];
		for (const [body, status, code, field] of cases) {
			const res = await correct(ids.charge, body);
			expect({ status: res.status, body: await res.json() }).toMatchObject({
				status,
				body: { code, ...(field ? { field } : {}) },
			});
			expect(await snapshot(ids.charge)).toEqual(before);
		}
	});

	test("a receipt corrected with an Expense line is a RULE_VIOLATION", async () => {
		const a = f.accounts.userA;
		const before = await snapshot(ids.salary);
		const res = await correct(ids.salary, {
			...salary(a),
			allocations: [{ accountId: a.Dining, amount: "20000.00" }],
		});
		expect(res.status).toBe(422);
		expect(await res.json()).toMatchObject({ code: "RULE_VIOLATION" });
		expect(await snapshot(ids.salary)).toEqual(before);
	});
});

describe("TEST-F07-04 / AC-F07-04 D-04 dates and the D-08 limit", () => {
	test("a future date or a date before the opening date is rejected without effect", async () => {
		const a = f.accounts.userA;
		const before = await snapshot(ids.charge);
		for (const date of [tomorrow(), "2026-10-31"]) {
			const res = await correct(ids.charge, cardCharge(a, { date }));
			expect(res.status).toBe(422);
			expect(await res.json()).toMatchObject({ code: "INVALID_DATE" });
			expect(await snapshot(ids.charge)).toEqual(before);
		}
	});

	test("the corrected total is checked against the card's payment limit; equal is accepted", async () => {
		const a = f.accounts.userA;
		const limit = await f.send(
			"PUT",
			`/api/accounts/${a["Credit card"]}/payment-limit`,
			{ body: { paymentLimit: "1000.00" }, cookie: alice },
		);
		expect(limit.status).toBe(200);
		const before = await snapshot(ids.charge);
		const over = await correct(
			ids.charge,
			cardCharge(a, {
				total: "1300.00",
				allocations: [
					{ accountId: a.Dining, amount: "800.00" },
					{ accountId: a.Groceries, amount: "500.00" },
				],
			}),
		);
		expect(over.status).toBe(422);
		expect(await over.json()).toMatchObject({ code: "PAYMENT_LIMIT_EXCEEDED" });
		expect(await snapshot(ids.charge)).toEqual(before);

		const equal = await correct(
			ids.charge,
			cardCharge(a, {
				total: "1000.00",
				allocations: [
					{ accountId: a.Dining, amount: "500.00" },
					{ accountId: a.Groceries, amount: "500.00" },
				],
			}),
		);
		expect(equal.status).toBe(200);
		expect((await f.balances(alice))["Credit card"]).toBe("500.00");
	});
});

describe("TEST-F07-05 / AC-F07-05 balances of the original and corrected accounts", () => {
	test("moving a charge away from a card that was already repaid is INSUFFICIENT_BALANCE", async () => {
		const a = f.accounts.userA;
		const before = await snapshot(ids.charge);
		const res = await correct(
			ids.charge,
			cardCharge(a, { primaryAccountId: a.Bank }),
		);
		expect(res.status).toBe(422);
		expect(await res.json()).toMatchObject({ code: "INSUFFICIENT_BALANCE" });
		expect(await snapshot(ids.charge)).toEqual(before);
	});

	test("a receipt reduced below what the bank already spent is a RULE_VIOLATION; an equal receipt is not double-counted", async () => {
		const a = f.accounts.userA;
		await post({
			form: "PAYMENT",
			primaryAccountId: a.Bank,
			date: "2026-11-04",
			total: "25000.00",
			allocations: [{ accountId: a.Groceries, amount: "25000.00" }],
		});
		const before = await snapshot(ids.salary);
		const reduced = await correct(ids.salary, {
			...salary(a),
			total: "15000.00",
			allocations: [{ accountId: a.Salary, amount: "15000.00" }],
		});
		expect(reduced.status).toBe(422);
		expect(await reduced.json()).toMatchObject({ code: "RULE_VIOLATION" });
		expect(await snapshot(ids.salary)).toEqual(before);

		const same = await correct(ids.salary, salary(a));
		expect(same.status).toBe(200);
		expect((await f.balances(alice)).Bank).toBe("4500.00");
	});
});

describe("TEST-F07-06 / AC-F07-06 the form cannot change", () => {
	test("a PAYMENT corrected as a RECEIVE is FORM_CHANGE_NOT_ALLOWED", async () => {
		const a = f.accounts.userA;
		const before = await snapshot(ids.charge);
		const res = await correct(ids.charge, {
			...salary(a),
			form: "RECEIVE",
		});
		expect(res.status).toBe(422);
		expect(await res.json()).toMatchObject({ code: "FORM_CHANGE_NOT_ALLOWED" });
		expect(await snapshot(ids.charge)).toEqual(before);
	});
});

describe("TEST-F07-07 / AC-F07-07 access control", () => {
	test("anonymous, Administrator, another User and unknown IDs cannot correct", async () => {
		const a = f.accounts.userA;
		const before = await snapshot(ids.charge);
		const body = cardCharge(a, {
			total: "1.00",
			allocations: [{ accountId: a.Dining, amount: "1.00" }],
		});

		const anonymous = await correct(ids.charge, body, "");
		expect(anonymous.status).toBe(401);
		expect(await anonymous.json()).toMatchObject({ code: "UNAUTHENTICATED" });

		const admin = await correct(ids.charge, body, await f.login("admin"));
		expect(admin.status).toBe(403);
		expect(await admin.json()).toMatchObject({ code: "FORBIDDEN" });

		const bob = await f.login("userB");
		const foreign = await correct(ids.charge, body, bob);
		expect(foreign.status).toBe(404);
		const foreignText = await foreign.text();
		expect(JSON.parse(foreignText)).toEqual({
			code: "NOT_FOUND",
			message: "Transaction not found.",
		});
		expect(foreignText).not.toContain("1200");

		for (const id of ["0b7d2f0e-0000-4000-8000-000000000000", "not-a-uuid"]) {
			const res = await correct(id, body);
			expect(res.status).toBe(404);
			expect(await res.json()).toMatchObject({ code: "NOT_FOUND" });
		}
		expect(await snapshot(ids.charge)).toEqual(before);
	});

	test("a User cannot correct their own transaction onto another User's account", async () => {
		const a = f.accounts.userA;
		const b = f.accounts.userB;
		const bob = await f.login("userB");
		const own = await post(cardCharge(b), bob);
		const bobBefore = await snapshot(own.id, bob);
		const aliceBefore = await f.balances(alice);
		const res = await correct(
			own.id,
			cardCharge(b, {
				allocations: [
					{ accountId: a.Dining, amount: "700.00" },
					{ accountId: b.Groceries, amount: "500.00" },
				],
			}),
			bob,
		);
		expect(res.status).toBe(404);
		expect(await res.json()).toEqual({
			code: "NOT_FOUND",
			message: "Account not found.",
		});
		expect(await snapshot(own.id, bob)).toEqual(bobBefore);
		expect(await f.balances(alice)).toEqual(aliceBefore);
	});
});

describe("TEST-F07-08 / AC-F07-08 a database failure rolls the correction back", () => {
	beforeEach(async () => {
		await f.db.execute(sql`
			create or replace function test_fail_correction_line() returns trigger language plpgsql as $$
			begin raise exception 'injected correction failure'; end $$`);
		await f.db.execute(sql`
			create trigger test_fail_correction_line before insert on transaction_allocations
			for each row when (new.amount_satang = 50001) execute function test_fail_correction_line()`);
	});
	afterEach(async () => {
		await f.db.execute(
			sql`drop trigger if exists test_fail_correction_line on transaction_allocations`,
		);
		await f.db.execute(
			sql`drop function if exists test_fail_correction_line()`,
		);
	});

	test("a failing corrected line leaves the original transaction and lines", async () => {
		const a = f.accounts.userA;
		const before = await snapshot(ids.charge);
		const res = await correct(
			ids.charge,
			cardCharge(a, {
				total: "1200.01",
				allocations: [
					{ accountId: a.Dining, amount: "700.00" },
					{ accountId: a.Groceries, amount: "500.01" },
				],
			}),
		);
		expect(res.status).toBe(500);
		const text = await res.text();
		expect(JSON.parse(text)).toEqual({
			code: "INTERNAL_ERROR",
			message: "The request could not be completed. Nothing was saved.",
		});
		expect(text).not.toContain("injected");
		expect(await snapshot(ids.charge)).toEqual(before);
		expect(before.detail.correctedAt).toBeNull();
	});
});

describe("TEST-F07-09 / AC-F07-09 concurrent writes", () => {
	test("a correction and a POST that together overdraw the bank cannot both apply", async () => {
		// Separate fixture: User B, Bank opening 10,000.00 and one 4,000.00 payment.
		const b = f.accounts.userB;
		const bob = await f.login("userB");
		await f.setOpening(b.Bank, 1_000_000n);
		const payment = (total: string, accountId: string) => ({
			form: "PAYMENT",
			primaryAccountId: b.Bank,
			date: "2026-11-02",
			total,
			allocations: [{ accountId, amount: total }],
		});
		const p = await post(payment("4000.00", b.Dining), bob);
		for (let round = 0; round < 5; round++) {
			const [corrected, created] = await Promise.all([
				correct(p.id, payment("8000.00", b.Dining), bob),
				f.send("POST", "/api/transactions", {
					body: payment("5000.00", b.Groceries),
					cookie: bob,
				}),
			]);
			const statuses = [corrected.status, created.status].sort();
			expect(statuses).toEqual(
				corrected.status === 200 ? [200, 422] : [201, 422],
			);
			const bank = (await f.balances(bob)).Bank;
			expect(bank).toBe(corrected.status === 200 ? "2000.00" : "1000.00");
			// Restore the round's starting state through the public API.
			const restore = await correct(p.id, payment("4000.00", b.Dining), bob);
			if (created.status === 201) {
				const id = ((await created.json()) as Tx).id;
				await f.db
					.delete(schema.transactions)
					.where(eq(schema.transactions.id, id));
			}
			expect(restore.status).toBe(200);
		}
	});

	test("two concurrent corrections of one transaction leave one complete version", async () => {
		const a = f.accounts.userA;
		const versions = [a.Dining, a.Groceries].map((accountId) =>
			cardCharge(a, { allocations: [{ accountId, amount: "1200.00" }] }),
		);
		const results = await Promise.all(
			versions.map((body) => correct(ids.charge, body)),
		);
		expect(results.map((r) => r.status)).toEqual([200, 200]);
		const lines = (await detail(ids.charge)).allocations;
		expect(lines).toHaveLength(1);
		expect([a.Dining, a.Groceries]).toContain(lines[0]?.accountId as string);
		expect(await f.counts()).toEqual({ transactions: 3, lines: 3 });
	});
});

describe("TEST-F07-10 / AC-F07-10 corrected_at column", () => {
	test("corrected_at is NULL until a correction and created_at never changes", async () => {
		const a = f.accounts.userA;
		const read = async () => {
			const rows = (await f.db.execute(
				sql`select created_at, corrected_at from transactions where id = ${ids.charge}`,
			)) as unknown as { created_at: Date; corrected_at: Date | null }[];
			return rows[0];
		};
		const before = await read();
		expect(before?.corrected_at).toBeNull();
		const res = await correct(ids.charge, cardCharge(a, { memo: "fixed" }));
		expect(res.status).toBe(200);
		const after = await read();
		expect(after?.corrected_at).not.toBeNull();
		expect(String(after?.created_at)).toBe(String(before?.created_at));
	});
});

describe("TEST-F07-12 / AC-F07-12 reads see one version of a corrected transaction", () => {
	// A second connection takes an ACCESS EXCLUSIVE lock on the allocation table, so a
	// read blocks exactly when it reaches its allocation query, after it has already read
	// the transaction (and account) rows. While the read waits, that connection corrects
	// the charge to 1,500.00 = Dining 900.00 + Groceries 600.00 and commits. Without one
	// snapshot the read would combine the old 1,200.00 total with the new lines.
	const OLD = {
		total: "1200.00",
		lines: ["700.00", "500.00"],
		balances: {
			"Credit card": "700.00",
			Dining: "700.00",
			Groceries: "500.00",
		},
		expense: "1200.00",
	};
	const NEW = {
		total: "1500.00",
		lines: ["900.00", "600.00"],
		balances: {
			"Credit card": "1000.00",
			Dining: "900.00",
			Groceries: "600.00",
		},
		expense: "1500.00",
	};
	type Version = typeof OLD;

	/** Runs `read` while a correction commits between its transaction and line queries. */
	const interleave = async (read: () => Promise<Response>) => {
		const a = f.accounts.userA;
		let pending: Promise<Response> | undefined;
		await f.db.transaction(async (tx) => {
			await tx.execute(
				sql`lock table transaction_allocations in access exclusive mode`,
			);
			pending = read();
			// Deterministic wait: until the read is blocked on the allocation lock.
			for (let i = 0; ; i++) {
				const waiting = (await f.db.execute(
					sql`select count(*)::int as n from pg_stat_activity
						where datname = current_database() and wait_event_type = 'Lock'
						and query ilike '%transaction_allocations%'`,
				)) as unknown as { n: number }[];
				if ((waiting[0]?.n ?? 0) > 0) break;
				if (i > 500)
					throw new Error("the read never reached the allocation query");
				await Bun.sleep(10);
			}
			const [charge] = await tx
				.update(schema.transactions)
				.set({ totalSatang: 150_000n, correctedAt: new Date() })
				.where(eq(schema.transactions.id, ids.charge))
				.returning();
			if (!charge) throw new Error("fixture charge missing");
			await tx
				.delete(schema.transactionAllocations)
				.where(eq(schema.transactionAllocations.transactionId, ids.charge));
			await tx.insert(schema.transactionAllocations).values([
				{
					ownerId: charge.ownerId,
					transactionId: ids.charge,
					accountId: a.Dining,
					amountSatang: 90_000n,
					position: 0,
				},
				{
					ownerId: charge.ownerId,
					transactionId: ids.charge,
					accountId: a.Groceries,
					amountSatang: 60_000n,
					position: 1,
				},
			]);
		});
		if (!pending) throw new Error("the read was not started");
		const res = await pending;
		expect(res.status).toBe(200);
		return res.json();
	};

	/** The version whose total matches the read; everything else must then match it. */
	const versionOf = (total: string): Version => {
		expect([OLD.total, NEW.total]).toContain(total);
		return total === OLD.total ? OLD : NEW;
	};
	const amounts = (t: Tx) => t.allocations.map((l) => l.amount);
	const byName = (rows: { name: string; balance: string }[]) =>
		Object.fromEntries(rows.map((r) => [r.name, r.balance]));

	test("transaction detail returns one complete version", async () => {
		const body = (await interleave(() =>
			f.send("GET", `/api/transactions/${ids.charge}`, { cookie: alice }),
		)) as Tx;
		expect(amounts(body)).toEqual(versionOf(body.total).lines);
	});

	test("transaction history returns one complete version", async () => {
		const history = (await interleave(() =>
			f.send("GET", "/api/transactions", { cookie: alice }),
		)) as Tx[];
		const charge = history.find((t) => t.id === ids.charge) as Tx;
		expect(amounts(charge)).toEqual(versionOf(charge.total).lines);
	});

	test("account balances come from one version", async () => {
		const balances = byName(
			(await interleave(() =>
				f.send("GET", "/api/accounts", { cookie: alice }),
			)) as { name: string; balance: string }[],
		);
		const version =
			balances["Credit card"] === OLD.balances["Credit card"] ? OLD : NEW;
		expect(balances).toMatchObject({
			...version.balances,
			Bank: "29500.00",
			Salary: "20000.00",
		});
	});

	test("the summary's expense and balances come from one version", async () => {
		const body = (await interleave(() =>
			f.send("GET", "/api/summary", { cookie: alice }),
		)) as { expense: string; accounts: { name: string; balance: string }[] };
		const version = body.expense === OLD.expense ? OLD : NEW;
		expect(body.expense).toBe(version.expense);
		expect(byName(body.accounts)).toMatchObject(version.balances);
	});

	// F-08 review fix (PR #66): the favourite response and the favourites list read through
	// the same snapshot, so a correction committing meanwhile cannot split them either.
	test("TEST-F08-16 the favourite update response returns one complete version", async () => {
		const body = (await interleave(() =>
			f.send("PUT", `/api/transactions/${ids.charge}/favourite`, {
				cookie: alice,
			}),
		)) as Tx;
		expect(body.favouritedAt).not.toBeNull();
		expect(amounts(body)).toEqual(versionOf(body.total).lines);
	});

	test("TEST-F08-17 the favourites list returns one complete version", async () => {
		const marked = await f.send(
			"PUT",
			`/api/transactions/${ids.charge}/favourite`,
			{ cookie: alice },
		);
		expect(marked.status).toBe(200);
		const list = (await interleave(() =>
			f.send("GET", "/api/favourites", { cookie: alice }),
		)) as Tx[];
		const charge = list.find((t) => t.id === ids.charge) as Tx;
		expect(amounts(charge)).toEqual(versionOf(charge.total).lines);
	});

	test("a filtered history returns one complete version (TEST-F07-15)", async () => {
		const a = f.accounts.userA;
		const history = (await interleave(() =>
			f.send("GET", `/api/transactions?accountId=${a.Dining}`, {
				cookie: alice,
			}),
		)) as Tx[];
		expect(history.map((t) => t.id)).toEqual([ids.charge]);
		const charge = history[0] as Tx;
		expect(amounts(charge)).toEqual(versionOf(charge.total).lines);
	});

	test("create and rename account responses read one version (TEST-F07-17)", async () => {
		const a = f.accounts.userA;
		type Dto = { name: string; balance: string };
		const renamed = (await interleave(() =>
			f.send("PATCH", `/api/accounts/${a["Credit card"]}`, {
				body: { name: "Visa card" },
				cookie: alice,
			}),
		)) as Dto;
		expect(renamed.name).toBe("Visa card");
		expect(["700.00", "1000.00"]).toContain(renamed.balance);
		const dining = (await interleave(() =>
			f.send("PATCH", `/api/accounts/${a.Dining}`, {
				body: { name: "Eating out" },
				cookie: alice,
			}),
		)) as Dto;
		expect(["900.00", "700.00"]).toContain(dining.balance);
	});

	test("the category summary returns one version (TEST-F07-16)", async () => {
		const body = (await interleave(() =>
			f.send("GET", "/api/summary/categories?from=2026-11-01&to=2026-11-30", {
				cookie: alice,
			}),
		)) as {
			expense: {
				total: string;
				accounts: { name: string; total: string }[];
			};
		};
		const version = body.expense.total === OLD.expense ? OLD : NEW;
		expect(body.expense.total).toBe(version.expense);
		const totals = Object.fromEntries(
			body.expense.accounts.map((r) => [r.name, r.total]),
		);
		expect(totals).toMatchObject({
			Dining: version.balances.Dining,
			Groceries: version.balances.Groceries,
		});
	});
});

// Sprint 2 #61 (F-04/F-05) widened the RECEIVE/PAYMENT combinations; F-07 must correct
// those transactions with the same shared rules. Expected values are written by hand.
describe("corrections of the #61 receive/payment combinations", () => {
	let wallet: string;
	let sam: string;
	let family: string;

	const createAccount = async (
		key: string,
		name: string,
		type: AccountType,
		openingAmountSatang = 0n,
	) => {
		const [owner] = await f.db
			.select({ id: schema.users.id })
			.from(schema.users)
			.where(eq(schema.users.email, FIXTURE.userA.email));
		const [row] = await f.db
			.insert(schema.accounts)
			.values({
				ownerId: (owner as { id: string }).id,
				key,
				name,
				type,
				openingAmountSatang,
				openingDate: OPENING_DATE,
			})
			.returning({ id: schema.accounts.id });
		return (row as { id: string }).id;
	};
	const body = (
		form: "RECEIVE" | "PAYMENT",
		primaryAccountId: string,
		total: string,
		lines: [string, string][],
	) => ({
		form,
		primaryAccountId,
		date: "2026-11-02",
		total,
		allocations: lines.map(([accountId, amount]) => ({ accountId, amount })),
	});
	const summary = async () =>
		(await (await f.send("GET", "/api/summary", { cookie: alice })).json()) as {
			income: string;
			expense: string;
		};

	beforeEach(async () => {
		wallet = await createAccount("wallet", "Wallet", "CASH", 80_000n);
		sam = await createAccount("loan-to-sam", "Loan to Sam", "LOAN_GIVEN");
		family = await createAccount("family-loan", "Family loan", "LOAN_TAKEN");
	});

	test("TEST-F07-13 / AC-F07-13: a mixed Income + Cash + Loan Taken receipt and a loan repayment are corrected in place", async () => {
		const a = f.accounts.userA;
		// Bank 29,500.00 and Salary 20,000.00 before these receipts (salary 20,000 - 500).
		const mixed = await post(
			body("RECEIVE", a.Bank, "2600.00", [
				[a.Salary, "2000.00"],
				[wallet, "100.00"],
				[family, "500.00"],
			]),
		);
		const res = await correct(
			mixed.id,
			body("RECEIVE", a.Bank, "3000.00", [
				[a.Salary, "1500.00"],
				[wallet, "500.00"],
				[family, "1000.00"],
			]),
		);
		expect(res.status).toBe(200);
		const saved = (await res.json()) as Tx;
		expect(saved.id).toBe(mixed.id);
		expect(saved.correctedAt).not.toBeNull();
		expect(saved.allocations.map((l) => l.amount)).toEqual([
			"1500.00",
			"500.00",
			"1000.00",
		]);
		expect(await f.balances(alice)).toMatchObject({
			Bank: "32500.00",
			Salary: "21500.00",
			Wallet: "300.00",
			"Family loan": "1000.00",
		});
		expect(await summary()).toMatchObject({
			income: "21500.00",
			expense: "1200.00",
		});
		expect(await f.counts()).toEqual({ transactions: 4, lines: 7 });

		// A loan repayment may be corrected up to exactly the receivable (3,000.00).
		await post(body("PAYMENT", a.Bank, "3000.00", [[sam, "3000.00"]]));
		const repaid = await post(
			body("RECEIVE", a.Bank, "1000.00", [[sam, "1000.00"]]),
		);
		const equal = await correct(
			repaid.id,
			body("RECEIVE", a.Bank, "3000.00", [[sam, "3000.00"]]),
		);
		expect(equal.status).toBe(200);
		expect(await f.balances(alice)).toMatchObject({
			Bank: "32500.00",
			"Loan to Sam": "0.00",
		});
		expect((await summary()).income).toBe("21500.00");
	});

	test("TEST-F07-14 / AC-F07-14: corrections that break the #61 receive rules are rejected with the POST codes and change nothing", async () => {
		const a = f.accounts.userA;
		const mixed = await post(
			body("RECEIVE", a.Bank, "700.00", [
				[a.Salary, "400.00"],
				[wallet, "300.00"],
			]),
		);
		await post(body("PAYMENT", a.Bank, "3000.00", [[sam, "3000.00"]]));
		const repaid = await post(
			body("RECEIVE", a.Bank, "1000.00", [[sam, "1000.00"]]),
		);
		const borrowed = await post(
			body("RECEIVE", a.Bank, "500.00", [[family, "500.00"]]),
		);
		await post(body("PAYMENT", a.Bank, "400.00", [[family, "400.00"]]));

		const rejects: [string, unknown, number, string][] = [
			// An Expense allocation is still invalid for RECEIVE.
			[
				mixed.id,
				body("RECEIVE", a.Bank, "700.00", [[a.Dining, "700.00"]]),
				422,
				"RULE_VIOLATION",
			],
			// A Loan Given primary is still invalid for RECEIVE.
			[
				mixed.id,
				body("RECEIVE", sam, "700.00", [[a.Salary, "700.00"]]),
				422,
				"RULE_VIOLATION",
			],
			// More than the Wallet holds (800.00).
			[
				mixed.id,
				body("RECEIVE", a.Bank, "800.01", [[wallet, "800.01"]]),
				422,
				"RULE_VIOLATION",
			],
			// More than the receivable (3,000.00).
			[
				repaid.id,
				body("RECEIVE", a.Bank, "3000.01", [[sam, "3000.01"]]),
				422,
				"RULE_VIOLATION",
			],
			// Lowering the borrowing would leave the later 400.00 repayment overdrawn.
			[
				borrowed.id,
				body("RECEIVE", a.Bank, "300.00", [[family, "300.00"]]),
				422,
				"RULE_VIOLATION",
			],
			// Another User's account is out of scope.
			[
				mixed.id,
				body("RECEIVE", a.Bank, "1.00", [[f.accounts.userB.Bank, "1.00"]]),
				404,
				"NOT_FOUND",
			],
		];
		for (const [id, payload, status, code] of rejects) {
			const before = await snapshot(id);
			const res = await correct(id, payload);
			expect(res.status).toBe(status);
			expect(((await res.json()) as { code: string }).code).toBe(code);
			expect(await snapshot(id)).toEqual(before);
		}
		expect((await detail(mixed.id)).correctedAt).toBeNull();
	});
});

describe("TEST-F07-18 / AC-F07-15 correction with renamed and newly created accounts (#63)", () => {
	test("a rename does not touch transactions; a correction can use a renamed and a new account", async () => {
		const a = f.accounts.userA;
		const renameRes = await f.send("PATCH", `/api/accounts/${a.Dining}`, {
			body: { name: "Eating out" },
			cookie: alice,
		});
		expect(renameRes.status).toBe(200);
		// The rename leaves the saved transaction unchanged (same allocation account IDs).
		const afterRename = await detail(ids.charge);
		expect(afterRename.correctedAt).toBeNull();
		expect(afterRename.allocations.map((l) => l.accountId)).toEqual([
			a.Dining,
			a.Groceries,
		]);

		const created = await f.send("POST", "/api/accounts", {
			body: { name: "Coffee", type: "EXPENSE" },
			cookie: alice,
		});
		expect(created.status).toBe(201);
		const coffee = ((await created.json()) as { id: string }).id;

		const res = await correct(
			ids.charge,
			cardCharge(a, {
				allocations: [
					{ accountId: a.Dining, amount: "900.00" },
					{ accountId: coffee, amount: "300.00" },
				],
			}),
		);
		expect(res.status).toBe(200);
		expect(await f.balances(alice)).toMatchObject({
			"Eating out": "900.00",
			Coffee: "300.00",
			Groceries: "0.00",
			"Credit card": "700.00",
		});
		expect(await f.counts()).toEqual({ transactions: 3, lines: 4 });
	});
});
