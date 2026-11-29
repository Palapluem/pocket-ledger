import { beforeEach, describe, expect, test } from "bun:test";
import { type AccountType, schema } from "@pocket-ledger/db";
import { eq } from "drizzle-orm";

import { cardCharge, financeFixture, OPENING_DATE } from "./finance-helpers";
import { FIXTURE } from "./helpers";

// Sprint 2 F-04/F-05 contract (docs/sprints/sprint-2/f04-f05-transaction-flows.md).
// Every expected balance below is written by hand from the System SDS effect matrix.

let f: Awaited<ReturnType<typeof financeFixture>>;
let alice: string;
let a: Awaited<ReturnType<typeof financeFixture>>["accounts"]["userA"];
let extra: { wallet: string; loanToSam: string; familyLoan: string };

const ownerId = async (who: "userA" | "userB") => {
	const [row] = await f.db
		.select({ id: schema.users.id })
		.from(schema.users)
		.where(eq(schema.users.email, FIXTURE[who].email));
	if (!row) throw new Error(`fixture user ${who} missing`);
	return row.id;
};

/** Creates an account directly in the database (F-03 creation is another Issue). */
const createAccount = async (
	who: "userA" | "userB",
	key: string,
	name: string,
	type: AccountType,
	openingAmountSatang = 0n,
) => {
	const [row] = await f.db
		.insert(schema.accounts)
		.values({
			ownerId: await ownerId(who),
			key,
			name,
			type,
			openingAmountSatang,
			openingDate: OPENING_DATE,
		})
		.returning({ id: schema.accounts.id });
	if (!row) throw new Error("account insert returned no row");
	return row.id;
};

beforeEach(async () => {
	f = await financeFixture();
	alice = await f.login("userA");
	a = f.accounts.userA;
	await f.setOpening(a.Bank, 1_000_000n);
	extra = {
		wallet: await createAccount("userA", "wallet", "Wallet", "CASH", 80_000n),
		loanToSam: await createAccount(
			"userA",
			"loan-to-sam",
			"Loan to Sam",
			"LOAN_GIVEN",
		),
		familyLoan: await createAccount(
			"userA",
			"family-loan",
			"Family loan",
			"LOAN_TAKEN",
		),
	};
});

const post = (body: unknown) =>
	f.send("POST", "/api/transactions", { body, cookie: alice });

const tx = (
	form: "RECEIVE" | "PAYMENT",
	primaryAccountId: string,
	total: string,
	allocations: [string, string][],
	date = "2026-11-02",
) => ({
	form,
	primaryAccountId,
	date,
	total,
	allocations: allocations.map(([accountId, amount]) => ({
		accountId,
		amount,
	})),
});

const accepted = async (body: unknown) => {
	const res = await post(body);
	const json = await res.json();
	if (res.status !== 201)
		throw new Error(`expected 201, got ${res.status}: ${JSON.stringify(json)}`);
	return json as { id: string; allocations: { accountId: string }[] };
};

const rejected = async (body: unknown, status: number, code: string) => {
	const before = {
		counts: await f.counts(),
		balances: await f.balances(alice),
	};
	const res = await post(body);
	expect(res.status).toBe(status);
	const json = (await res.json()) as { code: string; message: string };
	expect(json.code).toBe(code);
	expect(await f.counts()).toEqual(before.counts);
	expect(await f.balances(alice)).toEqual(before.balances);
	return json;
};

const summary = async () => {
	const res = await f.send("GET", "/api/summary", { cookie: alice });
	const json = (await res.json()) as { income: string; expense: string };
	return { income: json.income, expense: json.expense };
};

describe("S2-TEST-01 / S2-F04-AC-01 receive new borrowing into Cash", () => {
	test("Loan Taken allocation raises Bank and the loan debt; not income", async () => {
		await accepted(
			tx("RECEIVE", a.Bank, "5000.00", [[extra.familyLoan, "5000.00"]]),
		);
		const b = await f.balances(alice);
		expect(b.Bank).toBe("15000.00");
		expect(b["Family loan"]).toBe("5000.00");
		expect(await summary()).toEqual({ income: "0.00", expense: "0.00" });
		expect(await f.counts()).toEqual({ transactions: 1, lines: 1 });
	});
});

describe("S2-TEST-02 / S2-F04-AC-02 receive a loan repayment", () => {
	test("Loan Given allocation lowers the receivable; over-receipt is rejected", async () => {
		await accepted(
			tx(
				"PAYMENT",
				a.Bank,
				"3000.00",
				[[extra.loanToSam, "3000.00"]],
				"2026-11-02",
			),
		);
		await accepted(
			tx(
				"RECEIVE",
				a.Bank,
				"1250.50",
				[[extra.loanToSam, "1250.50"]],
				"2026-11-03",
			),
		);
		let b = await f.balances(alice);
		expect(b.Bank).toBe("8250.50");
		expect(b["Loan to Sam"]).toBe("1749.50");
		await rejected(
			tx(
				"RECEIVE",
				a.Bank,
				"1749.51",
				[[extra.loanToSam, "1749.51"]],
				"2026-11-04",
			),
			422,
			"RULE_VIOLATION",
		);
		b = await f.balances(alice);
		expect(b.Bank).toBe("8250.50");
		expect(b["Loan to Sam"]).toBe("1749.50");
		expect(await f.counts()).toEqual({ transactions: 2, lines: 2 });
		expect((await summary()).income).toBe("0.00");
	});
});

describe("S2-TEST-03 / S2-F04-AC-03 Cash-to-Cash transfer in", () => {
	test("Cash allocation moves money from Wallet into Bank; overdraft is rejected", async () => {
		await accepted(tx("RECEIVE", a.Bank, "300.00", [[extra.wallet, "300.00"]]));
		const b = await f.balances(alice);
		expect(b.Bank).toBe("10300.00");
		expect(b.Wallet).toBe("500.00");
		await rejected(
			tx("RECEIVE", a.Bank, "500.01", [[extra.wallet, "500.01"]]),
			422,
			"RULE_VIOLATION",
		);
		expect(await summary()).toEqual({ income: "0.00", expense: "0.00" });
	});
});

describe("S2-TEST-04 / S2-F04-AC-04 mixed receipt", () => {
	test("Income + Cash + Loan Taken lines; only the Income line is income", async () => {
		const saved = await accepted(
			tx("RECEIVE", a.Bank, "2600.00", [
				[a.Salary, "2000.00"],
				[extra.wallet, "100.00"],
				[extra.familyLoan, "500.00"],
			]),
		);
		expect(saved.allocations.map((l) => l.accountId)).toEqual([
			a.Salary,
			extra.wallet,
			extra.familyLoan,
		]);
		const b = await f.balances(alice);
		expect(b.Bank).toBe("12600.00");
		expect(b.Salary).toBe("2000.00");
		expect(b.Wallet).toBe("700.00");
		expect(b["Family loan"]).toBe("500.00");
		expect(await summary()).toEqual({ income: "2000.00", expense: "0.00" });
		expect(await f.counts()).toEqual({ transactions: 1, lines: 3 });
	});
});

describe("S2-TEST-05 / S2-F04-AC-05 receive combinations that stay invalid", () => {
	test("Expense allocation, non-Cash primaries and a foreign line are rejected", async () => {
		await rejected(
			tx("RECEIVE", a.Bank, "1.00", [[a.Dining, "1.00"]]),
			422,
			"RULE_VIOLATION",
		);
		for (const primary of [extra.loanToSam, extra.familyLoan]) {
			const json = await rejected(
				tx("RECEIVE", primary, "1.00", [[a.Salary, "1.00"]]),
				422,
				"RULE_VIOLATION",
			);
			expect(json.message).toBe(
				"Money can only be received into a Cash account.",
			);
		}
		await rejected(
			tx("RECEIVE", a.Bank, "1.00", [[f.accounts.userB.Bank, "1.00"]]),
			404,
			"NOT_FOUND",
		);
		expect(await f.counts()).toEqual({ transactions: 0, lines: 0 });
	});
});

describe("S2-TEST-06 / S2-F05-AC-01 give a loan from Cash", () => {
	test("Loan Given allocation lowers Bank and raises the receivable", async () => {
		await accepted(
			tx("PAYMENT", a.Bank, "3000.00", [[extra.loanToSam, "3000.00"]]),
		);
		const b = await f.balances(alice);
		expect(b.Bank).toBe("7000.00");
		expect(b["Loan to Sam"]).toBe("3000.00");
		expect((await summary()).expense).toBe("0.00");
	});
});

describe("S2-TEST-07 / S2-F05-AC-02 transfer to another Cash account", () => {
	test("Cash allocation moves money from Bank to Wallet", async () => {
		await accepted(
			tx("PAYMENT", a.Bank, "1500.00", [[extra.wallet, "1500.00"]]),
		);
		const b = await f.balances(alice);
		expect(b.Bank).toBe("8500.00");
		expect(b.Wallet).toBe("2300.00");
		expect(await summary()).toEqual({ income: "0.00", expense: "0.00" });
	});
});

describe("S2-TEST-08 / S2-F05-AC-03 repay a non-card loan", () => {
	test("Loan Taken repayment lowers Bank and debt; overpayment is rejected", async () => {
		await accepted(
			tx(
				"RECEIVE",
				a.Bank,
				"5000.00",
				[[extra.familyLoan, "5000.00"]],
				"2026-11-02",
			),
		);
		await accepted(
			tx(
				"PAYMENT",
				a.Bank,
				"2000.00",
				[[extra.familyLoan, "2000.00"]],
				"2026-11-03",
			),
		);
		const b = await f.balances(alice);
		expect(b.Bank).toBe("13000.00");
		expect(b["Family loan"]).toBe("3000.00");
		await rejected(
			tx(
				"PAYMENT",
				a.Bank,
				"3000.01",
				[[extra.familyLoan, "3000.01"]],
				"2026-11-04",
			),
			422,
			"INSUFFICIENT_BALANCE",
		);
		expect(await f.counts()).toEqual({ transactions: 2, lines: 2 });
	});
});

describe("S2-TEST-09 / S2-F05-AC-04 Cash payment to Expense", () => {
	test("Expense allocation lowers Bank and raises expense exactly", async () => {
		await accepted(tx("PAYMENT", a.Bank, "250.75", [[a.Dining, "250.75"]]));
		const b = await f.balances(alice);
		expect(b.Bank).toBe("9749.25");
		expect(b.Dining).toBe("250.75");
		expect(await summary()).toEqual({ income: "0.00", expense: "250.75" });
	});
});

describe("S2-TEST-10 / S2-F05-AC-05 mixed Cash payment", () => {
	test("Expense + Loan Taken + Loan Given + Cash lines apply each effect", async () => {
		await accepted(cardCharge(a));
		await accepted(
			tx(
				"PAYMENT",
				a.Bank,
				"4700.00",
				[
					[a.Groceries, "200.00"],
					[a["Credit card"], "1000.00"],
					[extra.loanToSam, "2500.00"],
					[extra.wallet, "1000.00"],
				],
				"2026-11-04",
			),
		);
		const b = await f.balances(alice);
		expect(b.Bank).toBe("5300.00");
		expect(b["Credit card"]).toBe("200.00");
		expect(b["Loan to Sam"]).toBe("2500.00");
		expect(b.Wallet).toBe("1800.00");
		expect(b.Groceries).toBe("700.00");
		expect(b.Dining).toBe("700.00");
		expect(await summary()).toEqual({ income: "0.00", expense: "1400.00" });
		expect(await f.counts()).toEqual({ transactions: 2, lines: 6 });
	});
});

describe("S2-TEST-11 / S2-F05-AC-06 Loan Taken charge to Expense and Cash", () => {
	test("a charge raises debt, Cash and expense; D-08 still limits charges", async () => {
		await accepted(
			tx("PAYMENT", a["Credit card"], "600.00", [
				[a.Dining, "100.00"],
				[extra.wallet, "500.00"],
			]),
		);
		const b = await f.balances(alice);
		expect(b["Credit card"]).toBe("600.00");
		expect(b.Wallet).toBe("1300.00");
		expect(b.Dining).toBe("100.00");
		expect(await summary()).toEqual({ income: "0.00", expense: "100.00" });

		const limit = await f.send(
			"PUT",
			`/api/accounts/${a["Credit card"]}/payment-limit`,
			{ body: { paymentLimit: "300.00" }, cookie: alice },
		);
		expect(limit.status).toBe(200);
		await rejected(
			tx("PAYMENT", a["Credit card"], "300.01", [[a.Dining, "300.01"]]),
			422,
			"PAYMENT_LIMIT_EXCEEDED",
		);
	});
});

describe("S2-TEST-12 / S2-F05-AC-07 payment combinations that stay invalid", () => {
	test("Income line, Loan Given primary, mixed overdraft and a foreign line are rejected", async () => {
		await rejected(
			tx("PAYMENT", a.Bank, "1.00", [[a.Salary, "1.00"]]),
			422,
			"INCOMPATIBLE_ACCOUNT",
		);
		await rejected(
			tx("PAYMENT", extra.loanToSam, "1.00", [[a.Dining, "1.00"]]),
			422,
			"INCOMPATIBLE_ACCOUNT",
		);
		await rejected(
			tx("PAYMENT", a.Bank, "10000.01", [
				[a.Dining, "0.01"],
				[extra.wallet, "10000.00"],
			]),
			422,
			"INSUFFICIENT_BALANCE",
		);
		const bobLoan = await createAccount(
			"userB",
			"loan-to-sam",
			"Bob loan to Sam",
			"LOAN_GIVEN",
		);
		await rejected(
			tx("PAYMENT", a.Bank, "1.00", [[bobLoan, "1.00"]]),
			404,
			"NOT_FOUND",
		);
		expect(await f.counts()).toEqual({ transactions: 0, lines: 0 });
		const b = await f.balances(alice);
		expect(b.Bank).toBe("10000.00");
		expect(b.Wallet).toBe("800.00");
	});
});
