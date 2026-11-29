import type { Database } from "@pocket-ledger/db";

/** A database handle or the transaction handle passed to a read callback. */
export type Query =
	| Database
	| Parameters<Parameters<Database["transaction"]>[0]>[0];

/**
 * F-07 consistent reads (PR #64 review): a response built from several queries runs them
 * in one read-only REPEATABLE READ transaction, so every query sees the same snapshot and
 * a correction committing meanwhile is either wholly visible or wholly invisible.
 */
export const readSnapshot = <T>(db: Database, read: (q: Query) => Promise<T>) =>
	db.transaction(read, {
		isolationLevel: "repeatable read",
		accessMode: "read only",
	});
