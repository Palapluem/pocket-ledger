import { beforeEach, describe, expect, test } from "bun:test";

import {
	cardCharge,
	financeFixture,
	repayment,
	salary,
} from "./finance-helpers";

/** Sprint 3 monthly report (docs/sprints/sprint-3/contract.md, AC-S3-R-01 to AC-S3-R-03). */

let f: Awaited<ReturnType<typeof financeFixture>>;
let alice: string;

const post = async (body: unknown, cookie = alice) => {
	const res = await f.send("POST", "/api/transactions", { body, cookie });
	if (res.status !== 201) throw new Error(`fixture rejected: ${res.status}`);
};
const report = async (query: string, cookie = alice) => {
	const res = await f.send("GET", `/api/reports/monthly${query}`, { cookie });
	return { status: res.status, body: (await res.json()) as unknown };
};

beforeEach(async () => {
	f = await financeFixture();
	alice = await f.login("userA");
	const a = f.accounts.userA;
	// Bank opens 2026-10-01 so October activity is allowed; values are written by hand.
	await f.setOpening(a.Bank, 1_000_000n, "2026-10-01");
	await f.setOpening(a["Credit card"], 0n, "2026-10-01");
	await post({
		form: "RECEIVE",
		primaryAccountId: a.Bank,
		date: "2026-10-15",
		total: "5000.00",
		allocations: [{ accountId: a.Salary, amount: "5000.00" }],
	});
	await post({
		form: "PAYMENT",
		primaryAccountId: a.Bank,
		date: "2026-10-31",
		total: "300.00",
		allocations: [{ accountId: a.Dining, amount: "300.00" }],
	});
	await post(salary(a));
	await post(cardCharge(a));
	await post(repayment(a));
});

describe("TEST-S3-R-01 / AC-S3-R-01 monthly totals", () => {
	test("November: income 20,000.00, expense 1,200.00, net 18,800.00; repayment and opening excluded", async () => {
		const a = f.accounts.userA;
		const { status, body } = await report("?month=2026-11");
		expect(status).toBe(200);
		expect(body).toEqual({
			month: "2026-11",
			income: "20000.00",
			expense: "1200.00",
			net: "18800.00",
			previous: { income: "5000.00", expense: "300.00" },
			incomeByAccount: [
				{ accountId: a.Salary, name: "Salary", amount: "20000.00" },
			],
			expenseByAccount: [
				{ accountId: a.Dining, name: "Dining", amount: "700.00" },
				{ accountId: a.Groceries, name: "Groceries", amount: "500.00" },
			],
		});
	});

	test("a month without activity is zero with empty lists", async () => {
		const { status, body } = await report("?month=2026-09");
		expect(status).toBe(200);
		expect(body).toEqual({
			month: "2026-09",
			income: "0.00",
			expense: "0.00",
			net: "0.00",
			previous: { income: "0.00", expense: "0.00" },
			incomeByAccount: [],
			expenseByAccount: [],
		});
	});
});

describe("TEST-S3-R-02 / AC-S3-R-02 boundaries and validation", () => {
	test("inclusive month edges: 31 Oct belongs to October, 2 Nov to November", async () => {
		const { body } = await report("?month=2026-10");
		expect(body).toMatchObject({
			income: "5000.00",
			expense: "300.00",
			net: "4700.00",
			previous: { income: "0.00", expense: "0.00" },
		});
	});

	test.each([
		["missing", ""],
		["malformed", "?month=2026-1"],
		["impossible month", "?month=2026-13"],
		["full date", "?month=2026-11-01"],
		["future month", "?month=2099-01"],
		["repeated", "?month=2026-11&month=2026-10"],
		["unknown key beside a valid month", "?month=2026-11&extra=1"],
		["unknown key only", "?foo=bar"],
		["year zero", "?month=0000-12"],
	])("%s is 400 INVALID_RANGE", async (_name, query) => {
		const { status, body } = await report(query);
		expect(status).toBe(400);
		expect(body).toMatchObject({ code: "INVALID_RANGE" });
	});
});

describe("TEST-S3-R-02 / AC-S3-R-02 literal years below 100", () => {
	test("a December-to-January report across years 0099 and 0100 keeps the literal year", async () => {
		const a = f.accounts.userA;
		// JavaScript remaps Date.UTC years 0 to 99 to 1900 to 1999; the report must not.
		await f.setOpening(a.Bank, 0n, "0099-01-01");
		await post({
			form: "RECEIVE",
			primaryAccountId: a.Bank,
			date: "0099-12-15",
			total: "5.00",
			allocations: [{ accountId: a.Salary, amount: "5.00" }],
		});
		await post({
			form: "RECEIVE",
			primaryAccountId: a.Bank,
			date: "0100-01-15",
			total: "10.00",
			allocations: [{ accountId: a.Salary, amount: "10.00" }],
		});
		const january = await report("?month=0100-01");
		expect(january.status).toBe(200);
		expect(january.body).toMatchObject({
			month: "0100-01",
			income: "10.00",
			previous: { income: "5.00", expense: "0.00" },
		});
		const first = await report("?month=0001-01");
		expect(first.status).toBe(200);
		expect(first.body).toMatchObject({
			month: "0001-01",
			income: "0.00",
			previous: { income: "0.00", expense: "0.00" },
		});
		const december = await report("?month=0099-12");
		expect(december.body).toMatchObject({
			month: "0099-12",
			income: "5.00",
		});
	});
});

describe("TEST-S3-R-03 / AC-S3-R-03 scope", () => {
	test("anonymous 401, Administrator 403, another User sees only their own data", async () => {
		expect((await report("?month=2026-11", "")).status).toBe(401);
		const admin = await report("?month=2026-11", await f.login("admin"));
		expect(admin.status).toBe(403);
		expect(admin.body).toMatchObject({ code: "FORBIDDEN" });
		const bob = await report("?month=2026-11", await f.login("userB"));
		expect(bob.status).toBe(200);
		expect(bob.body).toMatchObject({
			income: "0.00",
			expense: "0.00",
			incomeByAccount: [],
			expenseByAccount: [],
		});
	});
});
