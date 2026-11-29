import type { Database, TransactionForm } from "@pocket-ledger/db";
import { schema } from "@pocket-ledger/db";
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { Elysia } from "elysia";

import { formatAmount, isCalendarDate } from "./money";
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

	return new Elysia().get("/api/summary/categories", async ({ request }) => {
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
	});
}
