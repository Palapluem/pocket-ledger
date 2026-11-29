import { beforeEach, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";

import {
	cardCharge,
	financeFixture,
	repayment,
	salary,
} from "./finance-helpers";

// Sprint 3 F-08 favourites (FR-11); contract docs/sprints/sprint-3/contract.md.

let f: Awaited<ReturnType<typeof financeFixture>>;
let alice: string;
let ids: { salary: string; charge: string };

type Tx = {
	id: string;
	total: string;
	favouritedAt: string | null;
};

const call = (method: string, path: string, cookie = alice) =>
	f.send(method, path, { cookie });
const mark = (id: string, cookie = alice) =>
	call("PUT", `/api/transactions/${id}/favourite`, cookie);
const unmark = (id: string, cookie = alice) =>
	call("DELETE", `/api/transactions/${id}/favourite`, cookie);
const favourites = async (cookie = alice) =>
	(await (await call("GET", "/api/favourites", cookie)).json()) as Tx[];
const detail = async (id: string) =>
	(await (await call("GET", `/api/transactions/${id}`)).json()) as Tx;
const money = async (cookie = alice) => ({
	balances: await f.balances(cookie),
	summary: await (await call("GET", "/api/summary", cookie)).json(),
});

beforeEach(async () => {
	f = await financeFixture();
	alice = await f.login("userA");
	await f.setOpening(f.accounts.userA.Bank, 1_000_000n);
	const a = f.accounts.userA;
	const post = async (body: unknown) =>
		(
			(await (
				await f.send("POST", "/api/transactions", { body, cookie: alice })
			).json()) as Tx
		).id;
	ids = { salary: await post(salary(a)), charge: await post(cardCharge(a)) };
	await post(repayment(a));
});

describe("TEST-F08-11 / AC-F08-11 mark and unmark a favourite", () => {
	test("marking is idempotent, unmarking clears it, and no money changes", async () => {
		const before = await money();
		expect((await detail(ids.charge)).favouritedAt).toBeNull();

		const first = await mark(ids.charge);
		expect(first.status).toBe(200);
		const marked = (await first.json()) as Tx;
		expect(marked.id).toBe(ids.charge);
		expect(typeof marked.favouritedAt).toBe("string");
		const again = await mark(ids.charge);
		expect(again.status).toBe(200);
		expect(((await again.json()) as Tx).favouritedAt).toBe(marked.favouritedAt);
		expect((await detail(ids.charge)).favouritedAt).toBe(marked.favouritedAt);
		const column = (await f.db.execute(
			sql`select favourited_at from transactions where id = ${ids.charge}`,
		)) as unknown as { favourited_at: Date | null }[];
		expect(column[0]?.favourited_at).not.toBeNull();
		expect(await money()).toEqual(before);

		for (let i = 0; i < 2; i++) {
			const res = await unmark(ids.charge);
			expect(res.status).toBe(200);
			expect(((await res.json()) as Tx).favouritedAt).toBeNull();
		}
		expect((await detail(ids.charge)).favouritedAt).toBeNull();
		expect(await money()).toEqual(before);
	});
});

describe("TEST-F08-12 / AC-F08-12 list favourites", () => {
	test("lists only the owner's favourites, newest marked first, with corrected values", async () => {
		expect(await favourites()).toEqual([]);
		expect((await mark(ids.salary)).status).toBe(200);
		await Bun.sleep(1100); // favouritedAt has one-second precision.
		expect((await mark(ids.charge)).status).toBe(200);

		const bob = await f.login("userB");
		const bobCharge = (await (
			await f.send("POST", "/api/transactions", {
				body: cardCharge(f.accounts.userB),
				cookie: bob,
			})
		).json()) as Tx;
		expect((await mark(bobCharge.id, bob)).status).toBe(200);

		const a = f.accounts.userA;
		const corrected = await f.send("PUT", `/api/transactions/${ids.charge}`, {
			body: cardCharge(a, {
				total: "1500.00",
				allocations: [
					{ accountId: a.Dining, amount: "900.00" },
					{ accountId: a.Groceries, amount: "600.00" },
				],
			}),
			cookie: alice,
		});
		expect(corrected.status).toBe(200);

		const list = await favourites();
		expect(list.map((t) => t.id)).toEqual([ids.charge, ids.salary]);
		expect(list[0]?.total).toBe("1500.00");
		expect(list[0]?.favouritedAt).not.toBeNull();
		expect((await favourites(bob)).map((t) => t.id)).toEqual([bobCharge.id]);
	});
});

describe("TEST-F08-13 / AC-F08-13 access control", () => {
	test("anonymous, Administrator, another User and unknown IDs are rejected; nothing changes", async () => {
		const admin = await f.login("admin");
		const bob = await f.login("userB");
		for (const op of [mark, unmark]) {
			expect((await op(ids.charge, "")).status).toBe(401);
			expect((await op(ids.charge, admin)).status).toBe(403);
			const foreign = await op(ids.charge, bob);
			expect(foreign.status).toBe(404);
			expect(await foreign.json()).toEqual({
				code: "NOT_FOUND",
				message: "Transaction not found.",
			});
			for (const id of ["0b7d2f0e-0000-4000-8000-000000000000", "not-a-uuid"])
				expect((await op(id)).status).toBe(404);
		}
		expect((await call("GET", "/api/favourites", "")).status).toBe(401);
		expect((await call("GET", "/api/favourites", admin)).status).toBe(403);
		expect((await detail(ids.charge)).favouritedAt).toBeNull();

		// B cannot unmark A's favourite either.
		expect((await mark(ids.charge)).status).toBe(200);
		expect((await unmark(ids.charge, bob)).status).toBe(404);
		expect((await detail(ids.charge)).favouritedAt).not.toBeNull();
	});
});
