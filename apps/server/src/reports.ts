import type { Database, TransactionForm } from "@pocket-ledger/db";
import { schema } from "@pocket-ledger/db";
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { Elysia } from "elysia";

import { bangkokToday, formatAmount, isCalendarDate } from "./money";
import { readSnapshot } from "./snapshot";

/** Sprint 2 F-06 reporting (contract docs/sprints/sprint-2/f06-history-and-summaries.md). */

type Identity = { id: string; displayName: string; role: string };
type Failure = (status: number, code: string, message: string) => Response;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HISTORY_PARAMS = new Set(["from", "to", "accountId", "form", "q"]);
const MAX_QUERY_TEXT = 100;

export type HistoryFilter = {
	from?: string;
	to?: string;
	accountId?: string;
	form?: TransactionForm;
	/** Lower-cased memo text. */
	q?: string;
};

const HISTORY_MESSAGES: Record<string, string> = {
	from: "From must be a real date in YYYY-MM-DD form.",
	to: "To must be a real date in YYYY-MM-DD form.",
	range: "From must be on or before To.",
	accountId: "Choose a valid account.",
	form: "Type must be RECEIVE or PAYMENT.",
	q: `Memo text can be at most ${MAX_QUERY_TEXT} characters.`,
};

/**
 * Validates the history query. Empty values count as absent; unknown or repeated
 * parameters are rejected so a mistyped filter never returns the whole history.
 */
export function parseHistoryQuery(
	params: URLSearchParams,
): { filter: HistoryFilter } | { field: string; message: string } {
	const fail = (field: string) => ({
		field,
		message: HISTORY_MESSAGES[field] ?? `Unknown filter "${field}".`,
	});
	const seen = new Set<string>();
	for (const key of params.keys()) {
		if (!HISTORY_PARAMS.has(key) || seen.has(key)) return fail(key);
		seen.add(key);
	}
	const value = (key: string) => {
		const raw = params.get(key);
		return raw === null || raw.trim() === "" ? undefined : raw;
	};
	const filter: HistoryFilter = {};
	const from = value("from");
	const to = value("to");
	if (from !== undefined) {
		if (!isCalendarDate(from)) return fail("from");
		filter.from = from;
	}
	if (to !== undefined) {
		if (!isCalendarDate(to)) return fail("to");
		filter.to = to;
	}
	if (filter.from && filter.to && filter.from > filter.to) return fail("range");
	const accountId = value("accountId");
	if (accountId !== undefined) {
		if (!UUID.test(accountId)) return fail("accountId");
		filter.accountId = accountId.toLowerCase();
	}
	const form = value("form");
	if (form !== undefined) {
		if (form !== "RECEIVE" && form !== "PAYMENT") return fail("form");
		filter.form = form;
	}
	const q = value("q")?.trim();
	if (q !== undefined) {
		if (q.length > MAX_QUERY_TEXT) return fail("q");
		filter.q = q.toLowerCase();
	}
	return { filter };
}

type HistoryCandidate = {
	form: TransactionForm;
	primaryAccountId: string;
	date: string;
	memo: string | null;
	lines: { accountId: string }[];
};

/** All given filters must match (AND); dates are inclusive calendar dates (D-04). */
export function matchesHistory(filter: HistoryFilter, t: HistoryCandidate) {
	if (filter.from && t.date < filter.from) return false;
	if (filter.to && t.date > filter.to) return false;
	if (filter.form && t.form !== filter.form) return false;
	if (
		filter.accountId &&
		t.primaryAccountId !== filter.accountId &&
		!t.lines.some((l) => l.accountId === filter.accountId)
	)
		return false;
	if (filter.q && !(t.memo ?? "").toLowerCase().includes(filter.q))
		return false;
	return true;
}

/**
 * First and last calendar date of a YYYY-MM month, and the previous month's. Years are
 * literal: `Date.UTC` would remap years 0 to 99 to 1900 to 1999, so the year is set
 * explicitly. The earliest database date is 0001-01-01, so the month before 0001-01
 * is an empty range (its `to` precedes its `from`) instead of an invalid year 0 date.
 */
function monthRange(month: string) {
	const [y, m] = month.split("-").map(Number) as [number, number];
	const day = (year: number, mon: number, d: number) => {
		const date = new Date(0);
		date.setUTCFullYear(year, mon - 1, d);
		return date.toISOString().slice(0, 10);
	};
	const range = (year: number, mon: number) => ({
		from: day(year, mon, 1),
		to: day(year, mon + 1, 0),
	});
	const previous =
		y === 1 && m === 1
			? { from: "0001-01-01", to: "0000-12-31" }
			: m === 1
				? range(y - 1, 12)
				: range(y, m - 1);
	return { current: range(y, m), previous };
}

/** YYYY-MM from 0001-01; the database has no year 0. */
const MONTH = /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/;

/** Category summary: per Income/Expense account allocation totals, owner-scoped. */
export function reportRoutes(deps: {
	db: Database;
	identify: (request: Request) => Promise<Identity | null>;
	failure: Failure;
	json: (status: number, body: unknown) => Response;
}) {
	const { db, identify, failure, json } = deps;
	const { accounts, transactions: txns } = schema;
	const lines = schema.transactionAllocations;

	const summary = new Elysia().get(
		"/api/summary/categories",
		async ({ request }) => {
			const identity = await identify(request);
			if (!identity)
				return failure(401, "UNAUTHENTICATED", "Sign in to continue.");
			if (identity.role !== "user")
				return failure(
					403,
					"FORBIDDEN",
					"You do not have access to this operation.",
				);
			const url = new URL(request.url);
			const from = url.searchParams.get("from");
			const to = url.searchParams.get("to");
			if (!isCalendarDate(from) || !isCalendarDate(to) || from > to)
				return failure(
					400,
					"INVALID_RANGE",
					"Give both from and to as YYYY-MM-DD with from on or before to.",
				);

			// One snapshot for the account list and the line totals, so a correction that
			// commits meanwhile is wholly visible or wholly invisible (F-07, AC-F07-12).
			const { owned, rows } = await readSnapshot(db, async (q) => {
				const owned = await q
					.select({ id: accounts.id, name: accounts.name, type: accounts.type })
					.from(accounts)
					.where(
						and(
							eq(accounts.ownerId, identity.id),
							inArray(accounts.type, ["INCOME", "EXPENSE"]),
						),
					)
					.orderBy(asc(accounts.name), asc(accounts.id));
				// Owner scope on both tables before aggregation; the range is inclusive (D-04).
				const rows = await q
					.select({ accountId: lines.accountId, amount: lines.amountSatang })
					.from(lines)
					.innerJoin(txns, eq(txns.id, lines.transactionId))
					.where(
						and(
							eq(lines.ownerId, identity.id),
							eq(txns.ownerId, identity.id),
							gte(txns.occurredOn, from),
							lte(txns.occurredOn, to),
						),
					);
				return { owned, rows };
			});
			const totals = new Map<string, { satang: bigint; lines: number }>();
			for (const row of rows) {
				const current = totals.get(row.accountId) ?? { satang: 0n, lines: 0 };
				current.satang += row.amount;
				current.lines += 1;
				totals.set(row.accountId, current);
			}
			const group = (type: "INCOME" | "EXPENSE") => {
				let total = 0n;
				const list = owned
					.filter((a) => a.type === type)
					.map((a) => {
						const t = totals.get(a.id) ?? { satang: 0n, lines: 0 };
						total += t.satang;
						return {
							accountId: a.id,
							name: a.name,
							total: formatAmount(t.satang),
							lines: t.lines,
						};
					});
				return { total: formatAmount(total), accounts: list };
			};
			return json(200, {
				from,
				to,
				income: group("INCOME"),
				expense: group("EXPENSE"),
			});
		},
	);

	const monthly = new Elysia().get(
		"/api/reports/monthly",
		async ({ request }) => {
			const identity = await identify(request);
			if (!identity)
				return failure(401, "UNAUTHENTICATED", "Sign in to continue.");
			if (identity.role !== "user")
				return failure(
					403,
					"FORBIDDEN",
					"You do not have access to this operation.",
				);
			const params = new URL(request.url).searchParams;
			const all = params.getAll("month");
			const month = all[0];
			if (
				all.length !== 1 ||
				[...params.keys()].some((k) => k !== "month") ||
				!month ||
				!MONTH.test(month) ||
				month > bangkokToday().slice(0, 7)
			)
				return failure(
					400,
					"INVALID_RANGE",
					"Give month as YYYY-MM, not later than the current month.",
				);
			const { current, previous } = monthRange(month);
			const { owned, rows } = await readSnapshot(db, async (q) => {
				const owned = await q
					.select({ id: accounts.id, name: accounts.name, type: accounts.type })
					.from(accounts)
					.where(
						and(
							eq(accounts.ownerId, identity.id),
							inArray(accounts.type, ["INCOME", "EXPENSE"]),
						),
					);
				const rows = await q
					.select({
						accountId: lines.accountId,
						amount: lines.amountSatang,
						on: txns.occurredOn,
					})
					.from(lines)
					.innerJoin(txns, eq(txns.id, lines.transactionId))
					.where(
						and(
							eq(lines.ownerId, identity.id),
							eq(txns.ownerId, identity.id),
							gte(txns.occurredOn, previous.from),
							lte(txns.occurredOn, current.to),
						),
					);
				return { owned, rows };
			});
			const type = new Map(owned.map((a) => [a.id, a.type]));
			const sums = (from: string, to: string) => {
				const byAccount = new Map<string, bigint>();
				let income = 0n;
				let expense = 0n;
				for (const r of rows) {
					if (r.on < from || r.on > to) continue;
					const t = type.get(r.accountId);
					if (t === "INCOME") income += r.amount;
					else if (t === "EXPENSE") expense += r.amount;
					else continue;
					byAccount.set(
						r.accountId,
						(byAccount.get(r.accountId) ?? 0n) + r.amount,
					);
				}
				return { byAccount, income, expense };
			};
			const now = sums(current.from, current.to);
			const before = sums(previous.from, previous.to);
			const list = (kind: "INCOME" | "EXPENSE") =>
				owned
					.filter(
						(a) => a.type === kind && (now.byAccount.get(a.id) ?? 0n) > 0n,
					)
					.map((a) => ({
						id: a.id,
						name: a.name,
						v: now.byAccount.get(a.id) ?? 0n,
					}))
					.sort((x, y) =>
						x.v === y.v
							? x.name < y.name
								? -1
								: x.name > y.name
									? 1
									: 0
							: x.v > y.v
								? -1
								: 1,
					)
					.map((a) => ({
						accountId: a.id,
						name: a.name,
						amount: formatAmount(a.v),
					}));
			return json(200, {
				month,
				income: formatAmount(now.income),
				expense: formatAmount(now.expense),
				net: formatAmount(now.income - now.expense),
				previous: {
					income: formatAmount(before.income),
					expense: formatAmount(before.expense),
				},
				incomeByAccount: list("INCOME"),
				expenseByAccount: list("EXPENSE"),
			});
		},
	);

	return new Elysia().use(summary).use(monthly);
}
