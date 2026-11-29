import { financeFixture } from "./finance-helpers";

/**
 * Sprint 2 F-06 fixture (contract "Fixture F06"): four User A transactions T1 to T4 and
 * one User B transaction B1, all saved through the public API.
 */
export async function f06Fixture() {
	const f = await financeFixture();
	const alice = await f.login("userA");
	const bob = await f.login("userB");
	const admin = await f.login("admin");
	const a = f.accounts.userA;
	const b = f.accounts.userB;
	await f.setOpening(a.Bank, 1_000_000n);
	await f.setOpening(b.Bank, 100_000n);
	const save = async (cookie: string, body: unknown) => {
		const res = await f.send("POST", "/api/transactions", { body, cookie });
		if (res.status !== 201)
			throw new Error(`fixture transaction rejected: ${res.status}`);
		return ((await res.json()) as { id: string }).id;
	};
	const ids = {
		T1: await save(alice, {
			form: "RECEIVE",
			primaryAccountId: a.Bank,
			date: "2026-11-02",
			total: "20000.00",
			memo: "November salary",
			allocations: [{ accountId: a.Salary, amount: "20000.00" }],
		}),
		T2: await save(alice, {
			form: "PAYMENT",
			primaryAccountId: a["Credit card"],
			date: "2026-11-03",
			total: "1200.00",
			memo: "Weekend MARKET and dinner",
			allocations: [
				{ accountId: a.Dining, amount: "700.00" },
				{ accountId: a.Groceries, amount: "500.00" },
			],
		}),
		T3: await save(alice, {
			form: "PAYMENT",
			primaryAccountId: a.Bank,
			date: "2026-11-04",
			total: "500.00",
			memo: "Card repayment",
			allocations: [{ accountId: a["Credit card"], amount: "500.00" }],
		}),
		T4: await save(alice, {
			form: "PAYMENT",
			primaryAccountId: a.Bank,
			date: "2026-11-05",
			total: "45.67",
			memo: "market snacks",
			allocations: [
				{ accountId: a.Dining, amount: "12.34" },
				{ accountId: a.Groceries, amount: "33.33" },
			],
		}),
		B1: await save(bob, {
			form: "PAYMENT",
			primaryAccountId: b.Bank,
			date: "2026-11-03",
			total: "999.00",
			memo: "market",
			allocations: [{ accountId: b.Dining, amount: "999.00" }],
		}),
	};
	const get = async (path: string, cookie = alice) => {
		const res = await f.send("GET", path, { cookie });
		return { status: res.status, body: (await res.json()) as unknown };
	};
	return { f, alice, bob, admin, ids, get };
}
