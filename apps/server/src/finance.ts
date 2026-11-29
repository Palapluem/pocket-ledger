import type { Database } from "@pocket-ledger/db";
import { type AccountType, schema } from "@pocket-ledger/db";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { Elysia } from "elysia";

import {
	allocationEffect,
	bangkokToday,
	deriveBalances,
	formatAmount,
	isBalanceAccount,
	isCalendarDate,
	type LedgerTransaction,
	parseAmount,
	primaryEffect,
} from "./money";
import { matchesHistory, parseHistoryQuery } from "./reports";

type Identity = { id: string; displayName: string; role: string };
type Failure = (status: number, code: string, message: string) => Response;
type Query = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];

const { accounts, transactions: txns } = schema;
const lines = schema.transactionAllocations;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TYPE_ORDER: AccountType[] = [
	"CASH",
	"LOAN_TAKEN",
	"LOAN_GIVEN",
	"INCOME",
	"EXPENSE",
];
const MAX_LINES = 50;
const MAX_OPENING_SATANG = 9_223_372_036_854_775_807n;

/**
 * The Bun SQL driver returns PostgreSQL `date` values as Date objects at UTC midnight even
 * in Drizzle's string mode; normalise them to the D-04 YYYY-MM-DD form.
 */
const calendar = (value: string | Date) =>
	typeof value === "string" ? value : value.toISOString().slice(0, 10);
const MAX_MEMO = 200;

/** Opening balances allow zero and use the database's signed-BIGINT satang range. */
function parseOpeningAmount(value: unknown): bigint | null {
	if (typeof value !== "string") return null;
	const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(value);
	const whole = match?.[1];
	if (!match || whole === undefined || whole.length > 17) return null;
	const amount = BigInt(whole) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
	return amount <= MAX_OPENING_SATANG ? amount : null;
}

const PAYMENT_LIMIT_MESSAGE =
	"Enter a limit between 0.01 and 1,000,000,000.00 THB with at most two decimal places, or clear it.";

/** D-08: a payment limit is a money-format amount (0.01 to 1,000,000,000.00, no sign). */
function parsePaymentLimit(value: unknown): bigint | null | undefined {
	if (value === null) return null;
	return parseAmount(value) ?? undefined;
}

/** A domain rejection: thrown inside the database transaction so nothing is written. */
class Rejection extends Error {
	constructor(
		readonly status: number,
		readonly code: string,
		message: string,
	) {
		super(message);
	}
}

/**
 * F-07 consistent reads (PR #64 review): a response built from several queries runs them
 * in one read-only REPEATABLE READ transaction, so every query sees the same snapshot and
 * a correction committing meanwhile is either wholly visible or wholly invisible.
 */
const readSnapshot = <T>(db: Database, read: (q: Query) => Promise<T>) =>
	db.transaction(read, {
		isolationLevel: "repeatable read",
		accessMode: "read only",
	});

type AccountRow = typeof accounts.$inferSelect;
type TransactionRow = typeof txns.$inferSelect;
type LineRow = typeof lines.$inferSelect;

/** Every account and transaction of one owner; scoped before any calculation. */
async function loadLedger(q: Query, ownerId: string) {
	const accountRows = await q
		.select()
		.from(accounts)
		.where(eq(accounts.ownerId, ownerId));
	const transactionRows = await q
		.select()
		.from(txns)
		.where(eq(txns.ownerId, ownerId))
		.orderBy(desc(txns.occurredOn), desc(txns.createdAt), desc(txns.id));
	const lineRows = transactionRows.length
		? await q
				.select()
				.from(lines)
				.where(
					inArray(
						lines.transactionId,
						transactionRows.map((t) => t.id),
					),
				)
				.orderBy(asc(lines.position))
		: [];
	const linesByTransaction = new Map<string, LineRow[]>();
	for (const line of lineRows) {
		const list = linesByTransaction.get(line.transactionId) ?? [];
		list.push(line);
		linesByTransaction.set(line.transactionId, list);
	}
	const transactions = transactionRows.map((t) => ({
		...t,
		lines: linesByTransaction.get(t.id) ?? [],
	}));
	return { accounts: accountRows, transactions };
}

const asLedger = (
	t: TransactionRow & { lines: LineRow[] },
): LedgerTransaction => ({
	form: t.form,
	primaryAccountId: t.primaryAccountId,
	totalSatang: t.totalSatang,
	allocations: t.lines.map((l) => ({
		accountId: l.accountId,
		amountSatang: l.amountSatang,
	})),
});

const transactionDto = (t: TransactionRow & { lines: LineRow[] }) => ({
	id: t.id,
	form: t.form,
	primaryAccountId: t.primaryAccountId,
	date: calendar(t.occurredOn),
	total: formatAmount(t.totalSatang),
	memo: t.memo,
	createdAt: t.createdAt.toISOString(),
	correctedAt: t.correctedAt === null ? null : t.correctedAt.toISOString(),
	favouritedAt: t.favouritedAt === null ? null : t.favouritedAt.toISOString(),
	allocations: t.lines.map((l) => ({
		accountId: l.accountId,
		amount: formatAmount(l.amountSatang),
	})),
});

function accountDtos(ledger: Awaited<ReturnType<typeof loadLedger>>) {
	const balances = deriveBalances(
		ledger.accounts,
		ledger.transactions.map(asLedger),
	);
	return [...ledger.accounts]
		.sort(
			(a, b) =>
				TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) ||
				a.name.localeCompare(b.name) ||
				a.id.localeCompare(b.id),
		)
		.map((a: AccountRow) => ({
			id: a.id,
			name: a.name,
			type: a.type,
			currency: a.currency,
			openingAmount: formatAmount(a.openingAmountSatang),
			openingDate: a.openingDate === null ? null : calendar(a.openingDate),
			balance: formatAmount(balances.get(a.id) ?? 0n),
			paymentLimit:
				a.paymentLimitSatang === null
					? null
					: formatAmount(a.paymentLimitSatang),
		}));
}

export type TransactionInput = {
	form: "PAYMENT" | "RECEIVE";
	primaryAccountId: string;
	date: string;
	totalSatang: bigint;
	memo: string | null;
	allocations: { accountId: string; amountSatang: bigint }[];
};

/** Structural validation only (shape, exact amounts, real dates). */
function parseTransaction(
	body: unknown,
): { input: TransactionInput } | { field: string } {
	const b = (body ?? {}) as Record<string, unknown>;
	if (b.form !== "PAYMENT" && b.form !== "RECEIVE") return { field: "form" };
	if (typeof b.primaryAccountId !== "string" || !UUID.test(b.primaryAccountId))
		return { field: "primaryAccountId" };
	if (!isCalendarDate(b.date)) return { field: "date" };
	const totalSatang = parseAmount(b.total);
	if (totalSatang === null) return { field: "total" };
	if (
		b.memo !== undefined &&
		b.memo !== null &&
		(typeof b.memo !== "string" || b.memo.length > MAX_MEMO)
	)
		return { field: "memo" };
	if (
		!Array.isArray(b.allocations) ||
		b.allocations.length < 1 ||
		b.allocations.length > MAX_LINES
	)
		return { field: "allocations" };
	const allocations: TransactionInput["allocations"] = [];
	for (const [i, raw] of b.allocations.entries()) {
		const line = (raw ?? {}) as Record<string, unknown>;
		const amountSatang = parseAmount(line.amount);
		if (typeof line.accountId !== "string" || !UUID.test(line.accountId))
			return { field: `allocations[${i}].accountId` };
		if (amountSatang === null) return { field: `allocations[${i}].amount` };
		allocations.push({ accountId: line.accountId, amountSatang });
	}
	return {
		input: {
			form: b.form,
			primaryAccountId: b.primaryAccountId,
			date: b.date,
			totalSatang,
			memo: typeof b.memo === "string" && b.memo.trim() ? b.memo.trim() : null,
			allocations,
		},
	};
}

/** The saved version a correction replaces (F-07, D-09). */
type Replacing = { id: string; accountIds: string[] };

/**
 * Validates one transaction (D-03/D-04/D-08) inside the caller's database transaction:
 * ownership, form/type compatibility from the effect matrix, exact allocation sum, the
 * payment limit, date bounds and no negative balances, against locked account rows.
 * Throws a Rejection and writes nothing. `excludeTransactionId` leaves one saved
 * transaction out of the balance derivation so a replacement (F-07 correction) can reuse
 * these rules. `replacing` (F-07) removes the original version from the ledger and also
 * locks and balance-checks its accounts, so a correction cannot strand an account that
 * depended on the original's effect.
 */
export async function validateTransaction(
	tx: Query,
	ownerId: string,
	input: TransactionInput,
	options: { excludeTransactionId?: string; replacing?: Replacing } = {},
) {
	const excludedId = options.replacing?.id ?? options.excludeTransactionId;
	const ruleRejection = (code: string, message: string) =>
		new Rejection(
			422,
			input.form === "RECEIVE" ? "RULE_VIOLATION" : code,
			message,
		);
	const referenced = [
		input.primaryAccountId,
		...input.allocations.map((l) => l.accountId),
	];
	const locked = await tx
		.select()
		.from(accounts)
		.where(
			and(
				eq(accounts.ownerId, ownerId),
				inArray(accounts.id, [
					...new Set([...referenced, ...(options.replacing?.accountIds ?? [])]),
				]),
			),
		)
		.orderBy(asc(accounts.id))
		.for("update");
	const byId = new Map(locked.map((a) => [a.id, a]));
	// Out-of-scope references get the same answer as missing ones (no disclosure).
	if (referenced.some((id) => !byId.has(id)))
		throw new Rejection(404, "NOT_FOUND", "Account not found.");
	// The accounts of the version being saved; `locked` may also hold the original's.
	const involved = [...new Set(referenced)].map(
		(id) => byId.get(id) as AccountRow,
	);

	const lineIds = input.allocations.map((l) => l.accountId);
	if (
		new Set(lineIds).size !== lineIds.length ||
		lineIds.includes(input.primaryAccountId)
	)
		throw ruleRejection(
			"INVALID_ALLOCATION",
			"Each allocation must use a different account other than the primary account.",
		);
	const sum = input.allocations.reduce((s, l) => s + l.amountSatang, 0n);
	if (sum !== input.totalSatang)
		throw ruleRejection(
			"ALLOCATION_MISMATCH",
			"Allocations must add up exactly to the total.",
		);

	const primary = byId.get(input.primaryAccountId) as AccountRow;
	if (input.form === "RECEIVE" && primary.type !== "CASH")
		throw ruleRejection(
			"INCOMPATIBLE_ACCOUNT",
			"Money can only be received into a Cash account.",
		);
	if (primaryEffect(input.form, primary.type) === null)
		throw ruleRejection(
			"INCOMPATIBLE_ACCOUNT",
			"This account type cannot be the primary account for this form.",
		);
	for (const id of lineIds) {
		const account = byId.get(id) as AccountRow;
		if (allocationEffect(input.form, account.type) === null)
			throw ruleRejection(
				"INCOMPATIBLE_ACCOUNT",
				"An allocation account type is not allowed for this form.",
			);
	}

	// D-08: the owner-set payment limit of a Loan Taken primary account, read from the
	// row locked above. It precedes the D-04 date bounds and the balance check.
	if (
		input.form === "PAYMENT" &&
		primary.type === "LOAN_TAKEN" &&
		primary.paymentLimitSatang !== null &&
		input.totalSatang > primary.paymentLimitSatang
	)
		throw new Rejection(
			422,
			"PAYMENT_LIMIT_EXCEEDED",
			`A payment from this account cannot exceed THB ${formatAmount(primary.paymentLimitSatang)}.`,
		);

	if (input.date > bangkokToday())
		throw ruleRejection("INVALID_DATE", "The date cannot be later than today.");
	if (
		input.form === "RECEIVE" &&
		involved.some((a) => a.type === "CASH" && a.openingDate === null)
	)
		throw ruleRejection(
			"INVALID_DATE",
			"Set the Cash account opening date before recording this transaction.",
		);
	if (
		involved.some(
			(a) =>
				isBalanceAccount(a.type) &&
				(a.openingDate === null || input.date < calendar(a.openingDate)),
		)
	)
		throw ruleRejection(
			"INVALID_DATE",
			"The date cannot be before an affected account's opening date.",
		);

	const ledger = await loadLedger(tx, ownerId);
	const balances = deriveBalances(ledger.accounts, [
		...ledger.transactions.filter((t) => t.id !== excludedId).map(asLedger),
		{
			form: input.form,
			primaryAccountId: input.primaryAccountId,
			totalSatang: input.totalSatang,
			allocations: input.allocations,
		},
	]);
	if (
		locked.some(
			(a) => isBalanceAccount(a.type) && (balances.get(a.id) ?? 0n) < 0n,
		)
	)
		throw ruleRejection(
			"INSUFFICIENT_BALANCE",
			"This would make an account balance negative.",
		);
	return { accounts: byId };
}

async function insertLines(
	tx: Query,
	ownerId: string,
	transactionId: string,
	allocations: TransactionInput["allocations"],
) {
	const saved = await tx
		.insert(lines)
		.values(
			allocations.map((l, position) => ({
				ownerId,
				transactionId,
				accountId: l.accountId,
				amountSatang: l.amountSatang,
				position,
			})),
		)
		.returning();
	return saved.sort((a, b) => a.position - b.position);
}

/** Validates (validateTransaction) and saves one transaction atomically. */
async function saveTransaction(
	db: Database,
	ownerId: string,
	input: TransactionInput,
) {
	return db.transaction(async (tx) => {
		await validateTransaction(tx, ownerId, input);
		const [saved] = await tx
			.insert(txns)
			.values({
				ownerId,
				form: input.form,
				primaryAccountId: input.primaryAccountId,
				occurredOn: input.date,
				totalSatang: input.totalSatang,
				memo: input.memo,
			})
			.returning();
		if (!saved) throw new Error("transaction insert returned no row");
		const savedLines = await insertLines(
			tx,
			ownerId,
			saved.id,
			input.allocations,
		);
		return transactionDto({ ...saved, lines: savedLines });
	});
}

/**
 * F-07 (D-09): corrects one owned transaction in place. The transaction row is locked
 * first, so corrections of one transaction serialize; the rules then run as if the
 * corrected version were being saved, with the original's effects removed. Any rejection
 * or failure rolls back the whole correction.
 */
async function correctTransaction(
	db: Database,
	ownerId: string,
	transactionId: string,
	input: TransactionInput,
) {
	return db.transaction(async (tx) => {
		const [original] = await tx
			.select()
			.from(txns)
			.where(and(eq(txns.id, transactionId), eq(txns.ownerId, ownerId)))
			.limit(1)
			.for("update");
		if (!original)
			throw new Rejection(404, "NOT_FOUND", "Transaction not found.");
		if (original.form !== input.form)
			throw new Rejection(
				422,
				"FORM_CHANGE_NOT_ALLOWED",
				"A transaction's form cannot change. Record a new transaction instead.",
			);
		const originalLines = await tx
			.select({ accountId: lines.accountId })
			.from(lines)
			.where(eq(lines.transactionId, original.id));
		await validateTransaction(tx, ownerId, input, {
			replacing: {
				id: original.id,
				accountIds: [
					original.primaryAccountId,
					...originalLines.map((l) => l.accountId),
				],
			},
		});

		const [updated] = await tx
			.update(txns)
			.set({
				primaryAccountId: input.primaryAccountId,
				occurredOn: input.date,
				totalSatang: input.totalSatang,
				memo: input.memo,
				correctedAt: new Date(),
			})
			.where(and(eq(txns.id, original.id), eq(txns.ownerId, ownerId)))
			.returning();
		if (!updated) throw new Error("transaction update returned no row");
		await tx.delete(lines).where(eq(lines.transactionId, original.id));
		const savedLines = await insertLines(
			tx,
			ownerId,
			original.id,
			input.allocations,
		);
		return transactionDto({ ...updated, lines: savedLines });
	});
}

/** User-only financial routes (F-03 to F-06 shared model; Administrator forbidden). */
export function financeRoutes(deps: {
	db: Database;
	identify: (request: Request) => Promise<Identity | null>;
	failure: Failure;
	json: (status: number, body: unknown) => Response;
}) {
	const { db, identify, failure, json } = deps;
	const requireUser = async (request: Request) => {
		const identity = await identify(request);
		if (!identity)
			return { error: failure(401, "UNAUTHENTICATED", "Sign in to continue.") };
		if (identity.role !== "user")
			return {
				error: failure(
					403,
					"FORBIDDEN",
					"You do not have access to this operation.",
				),
			};
		return { identity };
	};

	/**
	 * F-08: marks (keeping the first mark time) or unmarks one owned transaction as a
	 * favourite. Only the flag changes; no financial value or balance is touched.
	 */
	const setFavourite = async (
		request: Request,
		id: string,
		favourite: boolean,
	) => {
		const guard = await requireUser(request);
		if (guard.error) return guard.error;
		const notFound = failure(404, "NOT_FOUND", "Transaction not found.");
		if (!UUID.test(id)) return notFound;
		const [updated] = await db
			.update(txns)
			.set({
				favouritedAt: favourite
					? sql`coalesce(${txns.favouritedAt}, now())`
					: null,
			})
			.where(and(eq(txns.id, id), eq(txns.ownerId, guard.identity.id)))
			.returning({ id: txns.id });
		if (!updated) return notFound;
		// The response reads the row and its allocations from one snapshot (F-07 AC-F07-12),
		// so a correction committing meanwhile cannot mix two versions.
		const found = await readSnapshot(db, async (q) => {
			const [row] = await q
				.select()
				.from(txns)
				.where(and(eq(txns.id, id), eq(txns.ownerId, guard.identity.id)));
			if (!row) return null;
			const rowLines = await q
				.select()
				.from(lines)
				.where(eq(lines.transactionId, row.id))
				.orderBy(asc(lines.position));
			return { ...row, lines: rowLines };
		});
		if (!found) return notFound;
		return json(200, transactionDto(found));
	};

	return new Elysia()
		.get("/api/accounts", async ({ request }) => {
			const guard = await requireUser(request);
			if (guard.error) return guard.error;
			return json(
				200,
				accountDtos(
					await readSnapshot(db, (q) => loadLedger(q, guard.identity.id)),
				),
			);
		})
		.get("/api/accounts/:id", async ({ request, params }) => {
			const guard = await requireUser(request);
			if (guard.error) return guard.error;
			const notFound = failure(404, "NOT_FOUND", "Account not found.");
			if (!UUID.test(params.id)) return notFound;

			const ledger = await readSnapshot(db, (q) =>
				loadLedger(q, guard.identity.id),
			);
			if (!ledger.accounts.some((account) => account.id === params.id))
				return notFound;
			const account = accountDtos(ledger).find((item) => item.id === params.id);
			return account ? json(200, account) : notFound;
		})
		.put("/api/accounts/:id/opening-balance", async ({ request, params }) => {
			const guard = await requireUser(request);
			if (guard.error) return guard.error;
			let body: unknown;
			try {
				body = await request.json();
			} catch {
				body = undefined;
			}
			const input = (body ?? {}) as Record<string, unknown>;
			const amountSatang = parseOpeningAmount(input.amount);
			if (amountSatang === null || !isCalendarDate(input.date))
				return failure(
					400,
					"INVALID_INPUT",
					"Enter a non-negative amount with up to two decimal places and a valid date.",
				);
			if (!UUID.test(params.id))
				return failure(404, "NOT_FOUND", "Account not found.");
			const openingDate = input.date;

			try {
				const accountDto = await db.transaction(async (tx) => {
					const [account] = await tx
						.select()
						.from(accounts)
						.where(
							and(
								eq(accounts.id, params.id),
								eq(accounts.ownerId, guard.identity.id),
							),
						)
						.orderBy(asc(accounts.id))
						.limit(1)
						.for("update");
					if (!account)
						throw new Rejection(404, "NOT_FOUND", "Account not found.");
					if (!isBalanceAccount(account.type))
						throw new Rejection(
							422,
							"RULE_VIOLATION",
							"Opening balances are only available for balance-bearing accounts.",
						);
					if (openingDate > bangkokToday())
						throw new Rejection(
							422,
							"RULE_VIOLATION",
							"Opening date cannot be later than today.",
						);

					const ledger = await loadLedger(tx, guard.identity.id);
					const relatedTransactions = ledger.transactions.filter(
						(transaction) =>
							transaction.primaryAccountId === account.id ||
							transaction.lines.some((line) => line.accountId === account.id),
					);
					if (
						relatedTransactions.some(
							(transaction) => calendar(transaction.occurredOn) < openingDate,
						)
					)
						throw new Rejection(
							422,
							"RULE_VIOLATION",
							"Opening date cannot be later than an existing related transaction.",
						);

					const currentBalances = deriveBalances(
						ledger.accounts,
						ledger.transactions.map(asLedger),
					);
					const currentBalance =
						currentBalances.get(account.id) ?? account.openingAmountSatang;
					const nextBalance =
						amountSatang + currentBalance - account.openingAmountSatang;
					if (nextBalance < 0n)
						throw new Rejection(
							422,
							"RULE_VIOLATION",
							"Opening change would make the account balance negative.",
						);

					const [updated] = await tx
						.update(accounts)
						.set({
							openingAmountSatang: amountSatang,
							openingDate,
							updatedAt: new Date(),
						})
						.where(
							and(
								eq(accounts.id, account.id),
								eq(accounts.ownerId, guard.identity.id),
							),
						)
						.returning();
					if (!updated)
						throw new Rejection(404, "NOT_FOUND", "Account not found.");

					const updatedLedger = {
						...ledger,
						accounts: ledger.accounts.map((row) =>
							row.id === updated.id ? updated : row,
						),
					};
					const result = accountDtos(updatedLedger).find(
						(item) => item.id === updated.id,
					);
					if (!result) throw new Error("updated account DTO was not produced");
					return result;
				});
				return json(200, accountDto);
			} catch (error) {
				if (error instanceof Rejection)
					return failure(error.status, error.code, error.message);
				throw error;
			}
		})
		.put("/api/accounts/:id/payment-limit", async ({ request, params }) => {
			const guard = await requireUser(request);
			if (guard.error) return guard.error;
			let body: unknown;
			try {
				body = await request.json();
			} catch {
				body = undefined;
			}
			// A root JSON value that is not an object (42, true, "text", null, an array) is
			// invalid input, not a crash.
			const input =
				typeof body === "object" && body !== null && !Array.isArray(body)
					? (body as Record<string, unknown>)
					: undefined;
			const limitSatang =
				input !== undefined && "paymentLimit" in input
					? parsePaymentLimit(input.paymentLimit)
					: undefined;
			if (limitSatang === undefined)
				return json(400, {
					code: "INVALID_INPUT",
					message: PAYMENT_LIMIT_MESSAGE,
					field: "paymentLimit",
				});
			if (!UUID.test(params.id))
				return failure(404, "NOT_FOUND", "Account not found.");

			try {
				const accountDto = await db.transaction(async (tx) => {
					const [account] = await tx
						.select()
						.from(accounts)
						.where(
							and(
								eq(accounts.id, params.id),
								eq(accounts.ownerId, guard.identity.id),
							),
						)
						.orderBy(asc(accounts.id))
						.limit(1)
						.for("update");
					if (!account)
						throw new Rejection(404, "NOT_FOUND", "Account not found.");
					if (account.type !== "LOAN_TAKEN")
						throw new Rejection(
							422,
							"RULE_VIOLATION",
							"A payment limit is only available for Loan Taken accounts.",
						);

					const [updated] = await tx
						.update(accounts)
						.set({ paymentLimitSatang: limitSatang, updatedAt: new Date() })
						.where(
							and(
								eq(accounts.id, account.id),
								eq(accounts.ownerId, guard.identity.id),
							),
						)
						.returning();
					if (!updated)
						throw new Rejection(404, "NOT_FOUND", "Account not found.");

					const ledger = await loadLedger(tx, guard.identity.id);
					const result = accountDtos(ledger).find(
						(item) => item.id === updated.id,
					);
					if (!result) throw new Error("updated account DTO was not produced");
					return result;
				});
				return json(200, accountDto);
			} catch (error) {
				if (error instanceof Rejection)
					return failure(error.status, error.code, error.message);
				throw error;
			}
		})
		.get("/api/transactions", async ({ request }) => {
			const guard = await requireUser(request);
			if (guard.error) return guard.error;
			// Sprint 2 F-06: optional filters; no query keeps the Sprint 1 response.
			const query = parseHistoryQuery(new URL(request.url).searchParams);
			if ("field" in query)
				return json(400, {
					code: "INVALID_INPUT",
					message: query.message,
					field: query.field,
				});
			const { filter } = query;
			const ledger = await readSnapshot(db, (q) =>
				loadLedger(q, guard.identity.id),
			);
			if (
				filter.accountId &&
				!ledger.accounts.some((account) => account.id === filter.accountId)
			)
				return failure(404, "NOT_FOUND", "Account not found.");
			return json(
				200,
				ledger.transactions
					.filter((t) =>
						matchesHistory(filter, { ...t, date: calendar(t.occurredOn) }),
					)
					.map(transactionDto),
			);
		})
		.get("/api/transactions/:id", async ({ request, params }) => {
			const guard = await requireUser(request);
			if (guard.error) return guard.error;
			const notFound = failure(404, "NOT_FOUND", "Transaction not found.");
			if (!UUID.test(params.id)) return notFound;
			const found = await readSnapshot(db, async (q) => {
				const [row] = await q
					.select()
					.from(txns)
					.where(
						and(eq(txns.id, params.id), eq(txns.ownerId, guard.identity.id)),
					);
				if (!row) return null;
				const rowLines = await q
					.select()
					.from(lines)
					.where(eq(lines.transactionId, row.id))
					.orderBy(asc(lines.position));
				return { ...row, lines: rowLines };
			});
			return found ? json(200, transactionDto(found)) : notFound;
		})
		.post("/api/transactions", async ({ request }) => {
			const guard = await requireUser(request);
			if (guard.error) return guard.error;
			let body: unknown;
			try {
				body = await request.json();
			} catch {
				body = undefined;
			}
			const parsed = parseTransaction(body);
			if ("field" in parsed) {
				return json(400, {
					code: "INVALID_INPUT",
					message:
						"Check the form, account, date and amounts (greater than 0, at most two decimals).",
					field: parsed.field,
				});
			}
			try {
				return json(
					201,
					await saveTransaction(db, guard.identity.id, parsed.input),
				);
			} catch (error) {
				if (error instanceof Rejection)
					return failure(error.status, error.code, error.message);
				throw error;
			}
		})
		.put("/api/transactions/:id", async ({ request, params }) => {
			const guard = await requireUser(request);
			if (guard.error) return guard.error;
			let body: unknown;
			try {
				body = await request.json();
			} catch {
				body = undefined;
			}
			const parsed = parseTransaction(body);
			if ("field" in parsed) {
				return json(400, {
					code: "INVALID_INPUT",
					message:
						"Check the form, account, date and amounts (greater than 0, at most two decimals).",
					field: parsed.field,
				});
			}
			if (!UUID.test(params.id))
				return failure(404, "NOT_FOUND", "Transaction not found.");
			try {
				return json(
					200,
					await correctTransaction(
						db,
						guard.identity.id,
						params.id,
						parsed.input,
					),
				);
			} catch (error) {
				if (error instanceof Rejection)
					return failure(error.status, error.code, error.message);
				throw error;
			}
		})
		.put("/api/transactions/:id/favourite", ({ request, params }) =>
			setFavourite(request, params.id, true),
		)
		.delete("/api/transactions/:id/favourite", ({ request, params }) =>
			setFavourite(request, params.id, false),
		)
		.get("/api/favourites", async ({ request }) => {
			const guard = await requireUser(request);
			if (guard.error) return guard.error;
			const ledger = await readSnapshot(db, (q) =>
				loadLedger(q, guard.identity.id),
			);
			const marked = ledger.transactions
				.filter((t) => t.favouritedAt !== null)
				.sort(
					(a, b) =>
						(b.favouritedAt?.getTime() ?? 0) -
							(a.favouritedAt?.getTime() ?? 0) || a.id.localeCompare(b.id),
				);
			return json(200, marked.map(transactionDto));
		})
		.get("/api/summary", async ({ request }) => {
			const guard = await requireUser(request);
			if (guard.error) return guard.error;
			const url = new URL(request.url);
			const from = url.searchParams.get("from");
			const to = url.searchParams.get("to");
			const bounded = from !== null || to !== null;
			if (
				bounded &&
				(!isCalendarDate(from) || !isCalendarDate(to) || from > to)
			)
				return failure(
					400,
					"INVALID_RANGE",
					"Give both from and to as YYYY-MM-DD with from on or before to.",
				);
			const ledger = await readSnapshot(db, (q) =>
				loadLedger(q, guard.identity.id),
			);
			const types = new Map(ledger.accounts.map((a) => [a.id, a.type]));
			let income = 0n;
			let expense = 0n;
			for (const t of ledger.transactions) {
				const day = calendar(t.occurredOn);
				if (bounded && (day < (from as string) || day > (to as string)))
					continue;
				for (const l of t.lines) {
					const type = types.get(l.accountId);
					if (t.form === "RECEIVE" && type === "INCOME")
						income += l.amountSatang;
					if (t.form === "PAYMENT" && type === "EXPENSE")
						expense += l.amountSatang;
				}
			}
			return json(200, {
				from: bounded ? from : null,
				to: bounded ? to : null,
				income: formatAmount(income),
				expense: formatAmount(expense),
				accounts: accountDtos(ledger),
			});
		});
}
