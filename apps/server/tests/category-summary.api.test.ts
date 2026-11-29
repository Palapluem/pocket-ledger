import { beforeEach, describe, expect, test } from "bun:test";

import { f06Fixture } from "./f06-fixture";

let fx: Awaited<ReturnType<typeof f06Fixture>>;

beforeEach(async () => {
	fx = await f06Fixture();
});

const categories = (query: string, cookie?: string) =>
	fx.get(`/api/summary/categories${query}`, cookie);

describe("S2-F06-TEST-04 / S2-F06-AC-07, AC-08 category summaries", () => {
	test("(a) a month gives exact per-account totals and grand totals", async () => {
		const a = fx.f.accounts.userA;
		const { status, body } = await categories("?from=2026-11-01&to=2026-11-30");
		expect(status).toBe(200);
		expect(body).toEqual({
			from: "2026-11-01",
			to: "2026-11-30",
			income: {
				total: "20000.00",
				accounts: [
					{ accountId: a.Salary, name: "Salary", total: "20000.00", lines: 1 },
				],
			},
			expense: {
				total: "1245.67",
				accounts: [
					{ accountId: a.Dining, name: "Dining", total: "712.34", lines: 2 },
					{
						accountId: a.Groceries,
						name: "Groceries",
						total: "533.33",
						lines: 2,
					},
				],
			},
		});
	});

	test("(b) inclusive boundaries and zero-activity accounts", async () => {
		const { status, body } = await categories("?from=2026-11-03&to=2026-11-04");
		expect(status).toBe(200);
		expect(body).toMatchObject({
			income: {
				total: "0.00",
				accounts: [{ name: "Salary", total: "0.00", lines: 0 }],
			},
			expense: {
				total: "1200.00",
				accounts: [
					{ name: "Dining", total: "700.00", lines: 1 },
					{ name: "Groceries", total: "500.00", lines: 1 },
				],
			},
		});
	});

	test("(c) a single day keeps exact satang", async () => {
		const { body } = await categories("?from=2026-11-05&to=2026-11-05");
		expect(body).toMatchObject({
			expense: {
				total: "45.67",
				accounts: [
					{ name: "Dining", total: "12.34", lines: 1 },
					{ name: "Groceries", total: "33.33", lines: 1 },
				],
			},
		});
	});

	test("(d) grand totals equal the Sprint 1 summary for the same range", async () => {
		const summary = await fx.get("/api/summary?from=2026-11-01&to=2026-11-30");
		expect(summary.body).toMatchObject({
			income: "20000.00",
			expense: "1245.67",
		});
		const { body } = await categories("?from=2026-11-01&to=2026-11-30");
		const names = [
			...(body as { income: { accounts: { name: string }[] } }).income.accounts,
			...(body as { expense: { accounts: { name: string }[] } }).expense
				.accounts,
		].map((row) => row.name);
		expect(names).not.toContain("Bank");
		expect(names).not.toContain("Credit card");
	});
});

describe("S2-F06-TEST-05 / S2-F06-AC-09, AC-10 range validation and scope", () => {
	test.each([
		["from only", "?from=2026-11-01"],
		["to only", "?to=2026-11-30"],
		["no range", ""],
		["impossible date", "?from=2026-02-30&to=2026-03-01"],
		["from after to", "?from=2026-11-05&to=2026-11-04"],
	])("%s is 400 INVALID_RANGE", async (_name, query) => {
		const { status, body } = await categories(query);
		expect(status).toBe(400);
		expect(body).toMatchObject({ code: "INVALID_RANGE" });
	});

	test("anonymous is 401 and Administrator is 403", async () => {
		const range = "?from=2026-11-01&to=2026-11-30";
		expect((await categories(range, "")).status).toBe(401);
		const admin = await categories(range, fx.admin);
		expect(admin.status).toBe(403);
		expect(admin.body).toMatchObject({ code: "FORBIDDEN" });
	});

	test("User B sees only their own allocations", async () => {
		const { body } = await categories(
			"?from=2026-11-01&to=2026-11-30",
			fx.bob,
		);
		expect(body).toMatchObject({
			income: { total: "0.00" },
			expense: {
				total: "999.00",
				accounts: [
					{ name: "Dining", total: "999.00", lines: 1 },
					{ name: "Groceries", total: "0.00", lines: 0 },
				],
			},
		});
	});
});
