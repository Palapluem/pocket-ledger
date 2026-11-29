import type { Database } from "@pocket-ledger/db";
import { type AccountType, schema } from "@pocket-ledger/db";
import { and, eq, ne, sql } from "drizzle-orm";
import { Elysia } from "elysia";

import { accountDtos, loadLedger } from "./finance";

/**
 * Sprint 2 F-03 account management (Issue #46, D-09): create and rename owned accounts.
 * Contract: docs/sprints/sprint-2/f03-account-management.md.
 */
type Identity = { id: string; displayName: string; role: string };
type Failure = (status: number, code: string, message: string) => Response;
type Json = (status: number, body: unknown) => Response;

const { accounts } = schema;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACCOUNT_TYPES: readonly AccountType[] = [
	"CASH",
	"LOAN_GIVEN",
	"LOAN_TAKEN",
	"INCOME",
	"EXPENSE",
];
export const MAX_ACCOUNT_NAME = 80;
const NAME_MESSAGE = `Enter an account name of 1 to ${MAX_ACCOUNT_NAME} characters.`;
const DUPLICATE_MESSAGE = "You already have an account with this name.";
const NAME_INDEX = "accounts_owner_name_lower_unique";

/**
 * Trimmed name with 1 to 80 Unicode code points, or null. U+0000 is rejected because
 * PostgreSQL text cannot store it (PR #63 review); it would otherwise fail as a 500.
 */
export function parseAccountName(value: unknown): string | null {
	if (typeof value !== "string" || value.includes("\u0000")) return null;
	const name = value.trim();
	const length = [...name].length;
	return length >= 1 && length <= MAX_ACCOUNT_NAME ? name : null;
}

/** A root JSON object whose keys are all allowed; otherwise the offending field. */
function objectBody(
	body: unknown,
	allowed: string[],
): { input: Record<string, unknown> } | { field: string } {
	if (typeof body !== "object" || body === null || Array.isArray(body))
		return { field: "body" };
	const extra = Object.keys(body).find((key) => !allowed.includes(key));
	return extra === undefined
		? { input: body as Record<string, unknown> }
		: { field: extra };
}

/** PostgreSQL unique violation on the D-09 name index, anywhere in the cause chain. */
function isDuplicateName(error: unknown): boolean {
	for (let e = error; e instanceof Error; e = e.cause) {
		const detail = e as Error & {
			errno?: string;
			code?: string;
			constraint?: string;
		};
		if (
			(detail.errno === "23505" || detail.code === "23505") &&
			(detail.constraint === undefined || detail.constraint === NAME_INDEX)
		)
			return true;
		if (e.message.includes(NAME_INDEX)) return true;
	}
	return false;
}

export function accountManagementRoutes(deps: {
	db: Database;
	identify: (request: Request) => Promise<Identity | null>;
	failure: Failure;
	json: Json;
}) {
	const { db, identify, failure, json } = deps;
	const invalid = (field: string, message: string) =>
		json(400, { code: "INVALID_INPUT", message, field });
	const duplicate = () =>
		json(409, {
			code: "DUPLICATE_NAME",
			message: DUPLICATE_MESSAGE,
			field: "name",
		});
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
	const readBody = async (request: Request) => {
		try {
			return (await request.json()) as unknown;
		} catch {
			return undefined;
		}
	};
	/** Another account of this owner already uses the name, ignoring case. */
	const nameTaken = async (
		ownerId: string,
		name: string,
		exceptId?: string,
	) => {
		const rows = await db
			.select({ id: accounts.id })
			.from(accounts)
			.where(
				and(
					eq(accounts.ownerId, ownerId),
					sql`lower(${accounts.name}) = lower(${name})`,
					exceptId ? ne(accounts.id, exceptId) : undefined,
				),
			)
			.limit(1);
		return rows.length > 0;
	};
	const dtoFor = async (ownerId: string, id: string) => {
		const dto = accountDtos(await loadLedger(db, ownerId)).find(
			(item) => item.id === id,
		);
		if (!dto) throw new Error("account DTO was not produced");
		return dto;
	};

	return new Elysia()
		.post("/api/accounts", async ({ request }) => {
			const guard = await requireUser(request);
			if (guard.error) return guard.error;
			const parsed = objectBody(await readBody(request), ["name", "type"]);
			if ("field" in parsed)
				return invalid(parsed.field, "Send only an account name and type.");
			const name = parseAccountName(parsed.input.name);
			if (name === null) return invalid("name", NAME_MESSAGE);
			const type = parsed.input.type;
			if (!ACCOUNT_TYPES.includes(type as AccountType))
				return invalid(
					"type",
					"Choose Cash, Loan given, Loan taken, Income or Expense.",
				);
			const ownerId = guard.identity.id;
			if (await nameTaken(ownerId, name)) return duplicate();

			const id = crypto.randomUUID();
			try {
				await db.insert(accounts).values({
					id,
					ownerId,
					key: `user-${id}`,
					name,
					type: type as AccountType,
				});
			} catch (error) {
				if (isDuplicateName(error)) return duplicate();
				throw error;
			}
			return json(201, await dtoFor(ownerId, id));
		})
		.patch("/api/accounts/:id", async ({ request, params }) => {
			const guard = await requireUser(request);
			if (guard.error) return guard.error;
			const parsed = objectBody(await readBody(request), ["name"]);
			if ("field" in parsed)
				return invalid(parsed.field, "Only the account name can be changed.");
			const name = parseAccountName(parsed.input.name);
			if (name === null) return invalid("name", NAME_MESSAGE);
			const notFound = failure(404, "NOT_FOUND", "Account not found.");
			if (!UUID.test(params.id)) return notFound;
			const ownerId = guard.identity.id;
			if (await nameTaken(ownerId, name, params.id)) {
				const [owned] = await db
					.select({ id: accounts.id })
					.from(accounts)
					.where(
						and(eq(accounts.id, params.id), eq(accounts.ownerId, ownerId)),
					);
				return owned ? duplicate() : notFound;
			}

			let updated: { id: string }[];
			try {
				updated = await db
					.update(accounts)
					.set({ name, updatedAt: new Date() })
					.where(and(eq(accounts.id, params.id), eq(accounts.ownerId, ownerId)))
					.returning({ id: accounts.id });
			} catch (error) {
				if (isDuplicateName(error)) return duplicate();
				throw error;
			}
			if (updated.length === 0) return notFound;
			return json(200, await dtoFor(ownerId, params.id));
		});
}
