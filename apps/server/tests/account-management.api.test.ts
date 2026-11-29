// Sprint 2 F-03 account management (Issue #46, docs/sprints/sprint-2/f03-account-management.md).
import { beforeEach, describe, expect, test } from "bun:test";
import { schema } from "@pocket-ledger/db";
import { seedStarterAccounts } from "@pocket-ledger/db/seed";
import { and, asc, count, eq } from "drizzle-orm";

import { cardCharge, financeFixture } from "./finance-helpers";
import { FIXTURE, testDatabaseUrl } from "./helpers";

type AccountDto = {
	id: string;
	name: string;
	type: string;
	currency: string;
	openingAmount: string;
	openingDate: string | null;
	balance: string;
	paymentLimit: string | null;
};

let f: Awaited<ReturnType<typeof financeFixture>>;
let alice: string;
let bob: string;

beforeEach(async () => {
	f = await financeFixture();
	alice = await f.login("userA");
	bob = await f.login("userB");
});

const create = (body: unknown, cookie = alice) =>
	f.send("POST", "/api/accounts", { body, cookie });
const rename = (id: string, body: unknown, cookie = alice) =>
	f.send("PATCH", `/api/accounts/${id}`, { body, cookie });
const createOk = async (name: string, type: string) => {
	const res = await create({ name, type });
	expect(res.status).toBe(201);
	return (await res.json()) as AccountDto;
};
const accountCount = async () => {
	const [row] = await f.db.select({ n: count() }).from(schema.accounts);
	return row?.n ?? -1;
};
const row = async (id: string) => {
	const [r] = await f.db
		.select()
		.from(schema.accounts)
		.where(eq(schema.accounts.id, id));
	return r;
};
const ledgerRows = async () => ({
	transactions: await f.db
		.select()
		.from(schema.transactions)
		.orderBy(asc(schema.transactions.id)),
	lines: await f.db
		.select()
		.from(schema.transactionAllocations)
		.orderBy(asc(schema.transactionAllocations.id)),
});

describe("S2-F03-STS-01 / S2-F03-AC-01 create one account of each type", () => {
	test("each of the five types is created, trimmed, not initialized and read back fresh", async () => {
		const inputs = [
			["  Savings  ", "CASH", "Savings"],
			["Lent to Ben", "LOAN_GIVEN", "Lent to Ben"],
			["Car loan", "LOAN_TAKEN", "Car loan"],
			["Bonus", "INCOME", "Bonus"],
			["Rent", "EXPENSE", "Rent"],
		] as const;
		for (const [name, type, trimmed] of inputs) {
			const res = await create({ name, type });
			expect(res.status).toBe(201);
			const body = (await res.json()) as AccountDto;
			expect(body).toEqual({
				id: expect.any(String),
				name: trimmed,
				type,
				currency: "THB",
				openingAmount: "0.00",
				openingDate: null,
				balance: "0.00",
				paymentLimit: null,
			});
			const fresh = await f.send("GET", `/api/accounts/${body.id}`, {
				cookie: alice,
			});
			expect(fresh.status).toBe(200);
			expect(await fresh.json()).toEqual(body);
			expect((await row(body.id))?.key).toBe(`user-${body.id}`);
		}
		const list = (await (
			await f.send("GET", "/api/accounts", { cookie: alice })
		).json()) as AccountDto[];
		expect(list).toHaveLength(10);
		for (const [, , trimmed] of inputs)
			expect(list.map((a) => a.name)).toContain(trimmed);
	});
});

describe("S2-F03-STS-02 / S2-F03-AC-02 name and type validation", () => {
	test.each([
		["empty name", { name: "", type: "CASH" }, "name"],
		["whitespace-only name", { name: "   ", type: "CASH" }, "name"],
		["non-string name", { name: 42, type: "CASH" }, "name"],
		["missing name", { type: "CASH" }, "name"],
		["81-character name", { name: "a".repeat(81), type: "CASH" }, "name"],
		// PostgreSQL text cannot store U+0000 (PR #63 review): a controlled 400, not a 500.
		["name containing NUL", { name: "Wal\u0000let", type: "CASH" }, "name"],
		["NUL-only name", { name: "\u0000", type: "CASH" }, "name"],
		["lower-case type", { name: "Wallet", type: "cash" }, "type"],
		["unknown type", { name: "Wallet", type: "SAVINGS" }, "type"],
		["missing type", { name: "Wallet" }, "type"],
		[
			"extra opening key",
			{ name: "Wallet", type: "CASH", openingAmount: "10.00" },
			"openingAmount",
		],
		["array body", [], "body"],
	])("%s is rejected as INVALID_INPUT", async (_label, body, field) => {
		const before = await accountCount();
		const res = await create(body);
		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({ code: "INVALID_INPUT", field });
		expect(await accountCount()).toBe(before);
	});

	test("an 80-character name (after trimming) is accepted", async () => {
		const name = "a".repeat(80);
		const body = await createOk(`  ${name} `, "EXPENSE");
		expect(body.name).toBe(name);
	});
});

describe("S2-F03-STS-03 / S2-F03-AC-03 duplicate names ignore case per owner", () => {
	test("A cannot reuse a name in another case; B can use the same name", async () => {
		const before = await accountCount();
		for (const name of ["bank", " BANK "]) {
			const res = await create({ name, type: "CASH" });
			expect(res.status).toBe(409);
			expect(await res.json()).toMatchObject({
				code: "DUPLICATE_NAME",
				field: "name",
			});
		}
		expect(await accountCount()).toBe(before);
		const other = await create({ name: "Savings", type: "CASH" }, bob);
		expect(other.status).toBe(201);
		await createOk("Savings", "CASH");
	});
});

describe("S2-F03-STS-04 / S2-F03-AC-03 concurrent creates and rename duplicates", () => {
	test("concurrent creates that differ only in case give one 201 and one 409", async () => {
		const results = await Promise.all([
			create({ name: "Travel", type: "EXPENSE" }),
			create({ name: "TRAVEL", type: "EXPENSE" }),
		]);
		expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
		const conflict = results.find((r) => r.status === 409);
		expect(await conflict?.json()).toMatchObject({ code: "DUPLICATE_NAME" });
	});

	test("rename to another account's name is 409; a case change of its own name is 200", async () => {
		const dining = f.accounts.userA.Dining;
		const res = await rename(dining, { name: "groceries" });
		expect(res.status).toBe(409);
		expect(await res.json()).toMatchObject({
			code: "DUPLICATE_NAME",
			field: "name",
		});
		expect((await row(dining))?.name).toBe("Dining");
		const own = await rename(f.accounts.userA.Bank, { name: "bank" });
		expect(own.status).toBe(200);
		expect(await own.json()).toMatchObject({ name: "bank" });
	});
});

describe("S2-F03-STS-05 / S2-F03-AC-04 opening state required before transaction use", () => {
	test("a new Cash or Loan account is rejected until its opening state is saved", async () => {
		await f.setOpening(f.accounts.userA.Bank, 1_000_000n);
		const wallet = await createOk("Wallet", "CASH");
		const lent = await createOk("Lent to Ben", "LOAN_GIVEN");
		const attempts = [
			{
				form: "PAYMENT",
				primaryAccountId: wallet.id,
				date: "2026-11-05",
				total: "100.00",
				allocations: [{ accountId: f.accounts.userA.Dining, amount: "100.00" }],
				expected: { status: 422, code: "INVALID_DATE", name: "Wallet" },
			},
			{
				form: "PAYMENT",
				primaryAccountId: f.accounts.userA.Bank,
				date: "2026-11-05",
				total: "100.00",
				allocations: [{ accountId: lent.id, amount: "100.00" }],
				expected: { status: 422, code: "INVALID_DATE", name: "Lent to Ben" },
			},
			{
				form: "RECEIVE",
				primaryAccountId: wallet.id,
				date: "2026-11-05",
				total: "100.00",
				allocations: [{ accountId: f.accounts.userA.Salary, amount: "100.00" }],
				expected: { status: 422, code: "RULE_VIOLATION", name: "Wallet" },
			},
		];
		for (const { expected, ...body } of attempts) {
			const res = await f.send("POST", "/api/transactions", {
				body,
				cookie: alice,
			});
			expect(res.status).toBe(expected.status);
			const error = (await res.json()) as { code: string; message: string };
			expect(error.code).toBe(expected.code);
			expect(error.message).toContain(`"${expected.name}"`);
			expect(error.message.toLowerCase()).toContain("opening");
		}
		expect(await f.counts()).toEqual({ transactions: 0, lines: 0 });

		const opened = await f.send(
			"PUT",
			`/api/accounts/${wallet.id}/opening-balance`,
			{ body: { amount: "500.00", date: "2026-11-01" }, cookie: alice },
		);
		expect(opened.status).toBe(200);
		const paid = await f.send("POST", "/api/transactions", {
			body: { ...attempts[0], expected: undefined },
			cookie: alice,
		});
		expect(paid.status).toBe(201);
		const balances = await f.balances(alice);
		expect(balances.Wallet).toBe("400.00");
	});
});

describe("S2-F03-STS-06 / S2-F03-AC-05 new classification accounts and unchanged rules", () => {
	test("a new Expense account is usable at once; D-03 compatibility still applies", async () => {
		await f.setOpening(f.accounts.userA.Bank, 100_000n);
		const rent = await createOk("Rent", "EXPENSE");
		const paid = await f.send("POST", "/api/transactions", {
			body: {
				form: "PAYMENT",
				primaryAccountId: f.accounts.userA.Bank,
				date: "2026-11-05",
				total: "300.00",
				allocations: [{ accountId: rent.id, amount: "300.00" }],
			},
			cookie: alice,
		});
		expect(paid.status).toBe(201);
		const balances = await f.balances(alice);
		expect(balances.Rent).toBe("300.00");
		expect(balances.Bank).toBe("700.00");

		const car = await createOk("Car loan", "LOAN_TAKEN");
		const opened = await f.send(
			"PUT",
			`/api/accounts/${car.id}/opening-balance`,
			{ body: { amount: "0.00", date: "2026-11-01" }, cookie: alice },
		);
		expect(opened.status).toBe(200);
		// Sprint 2 F-04 (#61): a RECEIVE allocated to a Loan Taken account is new borrowing.
		const borrowed = await f.send("POST", "/api/transactions", {
			body: {
				form: "RECEIVE",
				primaryAccountId: f.accounts.userA.Bank,
				date: "2026-11-05",
				total: "50.00",
				allocations: [{ accountId: car.id, amount: "50.00" }],
			},
			cookie: alice,
		});
		expect(borrowed.status).toBe(201);
		// An Expense allocation on RECEIVE stays outside the D-03 matrix.
		const receive = await f.send("POST", "/api/transactions", {
			body: {
				form: "RECEIVE",
				primaryAccountId: f.accounts.userA.Bank,
				date: "2026-11-05",
				total: "50.00",
				allocations: [{ accountId: rent.id, amount: "50.00" }],
			},
			cookie: alice,
		});
		expect(receive.status).toBe(422);
		expect(await receive.json()).toMatchObject({ code: "RULE_VIOLATION" });
	});
});

describe("S2-F03-STS-07 / S2-F03-AC-06, S2-F03-AC-07 rename keeps identity and links", () => {
	test("rename after a split charge keeps ID, type, opening, balance, limit and every link", async () => {
		const card = f.accounts.userA["Credit card"];
		await f.db
			.update(schema.accounts)
			.set({ paymentLimitSatang: 500_000n })
			.where(eq(schema.accounts.id, card));
		const charged = await f.send("POST", "/api/transactions", {
			body: cardCharge(f.accounts.userA),
			cookie: alice,
		});
		expect(charged.status).toBe(201);
		const saved = (await charged.json()) as { id: string };
		const before = await ledgerRows();

		const res = await rename(card, { name: "  Visa " });
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({
			id: card,
			name: "Visa",
			type: "LOAN_TAKEN",
			currency: "THB",
			openingAmount: "0.00",
			openingDate: "2026-11-01",
			balance: "1200.00",
			paymentLimit: "5000.00",
		});
		const dining = await rename(f.accounts.userA.Dining, {
			name: "Eating out",
		});
		expect(dining.status).toBe(200);
		expect(await ledgerRows()).toEqual(before);

		const detail = (await (
			await f.send("GET", `/api/transactions/${saved.id}`, { cookie: alice })
		).json()) as {
			primaryAccountId: string;
			allocations: { accountId: string }[];
		};
		expect(detail.primaryAccountId).toBe(card);
		expect(detail.allocations.map((l) => l.accountId)).toEqual([
			f.accounts.userA.Dining,
			f.accounts.userA.Groceries,
		]);
		const balances = await f.balances(alice);
		expect(balances.Visa).toBe("1200.00");
		expect(balances["Eating out"]).toBe("700.00");
		expect(balances["Credit card"]).toBeUndefined();
	});

	test("rename cannot change the type or other fields; invalid names are rejected; no delete", async () => {
		const bank = f.accounts.userA.Bank;
		for (const [body, field] of [
			[{ name: "Bank", type: "LOAN_TAKEN" }, "type"],
			[{ type: "LOAN_TAKEN" }, "type"],
			[{ name: "" }, "name"],
			[{ name: "x".repeat(81) }, "name"],
			[{ name: 7 }, "name"],
			[{ name: "Ba\u0000nk" }, "name"],
			[{ name: "Main\u0000" }, "name"],
			["Bank", "body"],
		] as const) {
			const res = await rename(bank, body);
			expect(res.status).toBe(400);
			expect(await res.json()).toMatchObject({ code: "INVALID_INPUT", field });
		}
		expect(await row(bank)).toMatchObject({ name: "Bank", type: "CASH" });
		const del = await f.send("DELETE", `/api/accounts/${bank}`, {
			cookie: alice,
		});
		expect(del.status).toBeGreaterThanOrEqual(400);
		expect(await row(bank)).toBeDefined();
	});
});

describe("S2-F03-STS-08 / S2-F03-AC-08 permissions", () => {
	test("anonymous 401 and Administrator 403 on create and rename, with no write", async () => {
		const admin = await f.login("admin");
		const before = await accountCount();
		const body = { name: "Sneaky", type: "CASH" };
		const anon = await f.send("POST", "/api/accounts", { body });
		expect(anon.status).toBe(401);
		const adm = await create(body, admin);
		expect(adm.status).toBe(403);
		const anonRename = await f.send(
			"PATCH",
			`/api/accounts/${f.accounts.userA.Bank}`,
			{ body: { name: "Sneaky" } },
		);
		expect(anonRename.status).toBe(401);
		const admRename = await rename(
			f.accounts.userA.Bank,
			{ name: "Sneaky" },
			admin,
		);
		expect(admRename.status).toBe(403);
		expect(await accountCount()).toBe(before);
		expect((await row(f.accounts.userA.Bank))?.name).toBe("Bank");
	});

	test("B cannot rename A's account (404) or see A's new account", async () => {
		const res = await rename(f.accounts.userA.Bank, { name: "Mine" }, bob);
		expect(res.status).toBe(404);
		expect(await res.json()).toEqual({
			code: "NOT_FOUND",
			message: "Account not found.",
		});
		expect((await row(f.accounts.userA.Bank))?.name).toBe("Bank");
		const unknown = await rename("not-a-uuid", { name: "Mine" });
		expect(unknown.status).toBe(404);

		await createOk("Savings", "CASH");
		const list = (await (
			await f.send("GET", "/api/accounts", { cookie: bob })
		).json()) as AccountDto[];
		expect(list.map((a) => a.name)).not.toContain("Savings");
		expect(list).toHaveLength(5);
	});
});

describe("S2-F03-STS-09 / S2-F03-AC-09 database constraints and seed rerun", () => {
	const ownerA = async () => {
		const [u] = await f.db
			.select({ id: schema.users.id })
			.from(schema.users)
			.where(eq(schema.users.email, FIXTURE.userA.email));
		if (!u) throw new Error("user A missing");
		return u.id;
	};

	test.each([
		["a case-insensitive duplicate", "BANK"],
		["a leading space", " Wallet"],
		["an 81-character name", "n".repeat(81)],
		["an empty name", ""],
	])("the database rejects %s", async (_label, name) => {
		const ownerId = await ownerA();
		// A Drizzle query is a thenable, not a Promise: run it inside an async function.
		const insert = async () =>
			await f.db.insert(schema.accounts).values({
				ownerId,
				key: `direct-${crypto.randomUUID()}`,
				name,
				type: "CASH",
			});
		await expect(insert()).rejects.toThrow();
	});

	test("rerunning the seed with a missing starter whose name the owner now uses keeps every account", async () => {
		const ownerId = await ownerA();
		await f.db
			.delete(schema.accounts)
			.where(eq(schema.accounts.id, f.accounts.userA.Groceries));
		await createOk("groceries", "EXPENSE");
		expect((await rename(f.accounts.userA.Bank, { name: "Main" })).status).toBe(
			200,
		);
		await createOk("Bank", "CASH");
		const before = await f.db
			.select()
			.from(schema.accounts)
			.where(eq(schema.accounts.ownerId, ownerId))
			.orderBy(asc(schema.accounts.id));
		const inserted = await seedStarterAccounts(testDatabaseUrl(), [
			FIXTURE.userA.email,
		]);
		expect(inserted).toBe(0);
		const after = await f.db
			.select()
			.from(schema.accounts)
			.where(and(eq(schema.accounts.ownerId, ownerId)))
			.orderBy(asc(schema.accounts.id));
		expect(after).toEqual(before);
	});
});
