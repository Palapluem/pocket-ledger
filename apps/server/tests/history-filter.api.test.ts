import { beforeEach, describe, expect, test } from "bun:test";
import { schema } from "@pocket-ledger/db";
import { eq } from "drizzle-orm";

import { FIXTURE } from "./helpers";
import { f06Fixture } from "./f06-fixture";

let fx: Awaited<ReturnType<typeof f06Fixture>>;

beforeEach(async () => {
	fx = await f06Fixture();
});

type Row = {
	id: string;
	total: string;
	allocations: { accountId: string; amount: string }[];
};

/** Transaction refs (T1..T4, B1) of a history response, in response order. */
const refs = async (query: string) => {
	const { status, body } = await fx.get(`/api/transactions${query}`);
	expect(status).toBe(200);
	const byId = new Map(Object.entries(fx.ids).map(([k, v]) => [v, k]));
	return (body as Row[]).map((t) => byId.get(t.id) ?? t.id);
};

describe("S2-F06-TEST-01 / S2-F06-AC-01 to AC-04 history filters", () => {
	test("(a) no query keeps the full Sprint 1 history and order", async () => {
		expect(await refs("")).toEqual(["T4", "T3", "T2", "T1"]);
	});

	test.each([
		["(b) inclusive range", "?from=2026-11-03&to=2026-11-04", ["T3", "T2"]],
		["(c) from only", "?from=2026-11-04", ["T4", "T3"]],
		["(d) to only", "?to=2026-11-02", ["T1"]],
		["(e) one day", "?from=2026-11-03&to=2026-11-03", ["T2"]],
		["(i) RECEIVE", "?form=RECEIVE", ["T1"]],
		["(j) PAYMENT", "?form=PAYMENT", ["T4", "T3", "T2"]],
		["(k) memo lower case", "?q=market", ["T4", "T2"]],
		["(l) memo upper case", "?q=MARKET", ["T4", "T2"]],
		["(m) memo trimmed", "?q=%20salary%20", ["T1"]],
		["(n) memo no match", "?q=nomatch", []],
		["(p) empty memo is absent", "?q=", ["T4", "T3", "T2", "T1"]],
	])("%s", async (_name, query, expected) => {
		expect(await refs(query)).toEqual(expected);
	});

	test("(f, g, h) account filter matches the primary account or any allocation", async () => {
		const a = fx.f.accounts.userA;
		expect(await refs(`?accountId=${a["Credit card"]}`)).toEqual(["T3", "T2"]);
		expect(await refs(`?accountId=${a.Dining}`)).toEqual(["T4", "T2"]);
		expect(await refs(`?accountId=${a.Bank}`)).toEqual(["T4", "T3", "T1"]);
		const { body } = await fx.get(`/api/transactions?accountId=${a.Dining}`);
		const t2 = (body as Row[]).find((t) => t.id === fx.ids.T2);
		expect(t2?.allocations).toEqual([
			{ accountId: a.Dining, amount: "700.00" },
			{ accountId: a.Groceries, amount: "500.00" },
		]);
	});

	test("(o) filters combine with AND", async () => {
		const a = fx.f.accounts.userA;
		expect(
			await refs(
				`?form=PAYMENT&accountId=${a.Dining}&from=2026-11-04&q=SNACK`,
			),
		).toEqual(["T4"]);
	});
});

describe("S2-F06-TEST-02 / S2-F06-AC-05 malformed history queries", () => {
	test.each([
		["impossible from", "?from=2026-02-30", "from"],
		["malformed to", "?to=20261104", "to"],
		["from after to", "?from=2026-11-05&to=2026-11-04", "range"],
		["unknown form", "?form=TRANSFER", "form"],
		["lower-case form", "?form=payment", "form"],
		["malformed account", "?accountId=not-a-uuid", "accountId"],
		["memo too long", `?q=${"a".repeat(101)}`, "q"],
		[
			"unknown parameter",
			"?account=00000000-0000-4000-8000-000000000000",
			"account",
		],
		["repeated parameter", "?form=RECEIVE&form=PAYMENT", "form"],
	])("%s is 400 INVALID_INPUT", async (_name, query, field) => {
		const { status, body } = await fx.get(`/api/transactions${query}`);
		expect(status).toBe(400);
		expect(body).toMatchObject({ code: "INVALID_INPUT", field });
	});
});

describe("S2-F06-TEST-03 / S2-F06-AC-06, AC-10 history filter scope", () => {
	test("a foreign account and an unknown account get the same 404", async () => {
		const foreign = await fx.get(
			`/api/transactions?accountId=${fx.f.accounts.userB.Dining}`,
		);
		const unknown = await fx.get(
			"/api/transactions?accountId=00000000-0000-4000-8000-000000000000",
		);
		expect(foreign).toEqual({
			status: 404,
			body: { code: "NOT_FOUND", message: "Account not found." },
		});
		expect(unknown).toEqual(foreign);
	});

	test("another User's transaction never appears in a filtered result", async () => {
		for (const query of [
			"?q=market",
			`?accountId=${fx.f.accounts.userA.Dining}`,
			"?from=2026-11-03&to=2026-11-03",
		])
			expect(await refs(query)).not.toContain("B1");
	});

	test("anonymous is 401 and Administrator is 403", async () => {
		expect((await fx.get("/api/transactions?form=PAYMENT", "")).status).toBe(
			401,
		);
		const admin = await fx.get("/api/transactions?form=PAYMENT", fx.admin);
		expect(admin.status).toBe(403);
		expect(admin.body).toMatchObject({ code: "FORBIDDEN" });
	});
});

describe("S2-F06-TEST-06 / S2-F06-AC-11 results come from persisted rows", () => {
	test("a row written directly to the database is filtered and summarised", async () => {
		const a = fx.f.accounts.userA;
		const [owner] = await fx.f.db
			.select({ id: schema.users.id })
			.from(schema.users)
			.where(eq(schema.users.email, FIXTURE.userA.email));
		if (!owner) throw new Error("User A missing");
		const [row] = await fx.f.db
			.insert(schema.transactions)
			.values({
				ownerId: owner.id,
				form: "PAYMENT",
				primaryAccountId: a.Bank,
				occurredOn: "2026-11-06",
				totalSatang: 1n,
				memo: "Direct row",
			})
			.returning();
		if (!row) throw new Error("insert failed");
		await fx.f.db.insert(schema.transactionAllocations).values({
			ownerId: owner.id,
			transactionId: row.id,
			accountId: a.Groceries,
			amountSatang: 1n,
			position: 0,
		});

		const { body } = await fx.get("/api/transactions?from=2026-11-06");
		expect((body as Row[]).map((t) => [t.id, t.total])).toEqual([
			[row.id, "0.01"],
		]);
		const summary = await fx.get(
			"/api/summary/categories?from=2026-11-01&to=2026-11-30",
		);
		expect(summary.status).toBe(200);
		expect(summary.body).toMatchObject({
			expense: {
				total: "1245.68",
				accounts: [
					{ name: "Dining", total: "712.34", lines: 2 },
					{ name: "Groceries", total: "533.34", lines: 3 },
				],
			},
		});
	});
});
