// Sprint 2 F-03 migration 0006 upgrade path (Issue #46, PR #63 review;
// docs/sprints/sprint-2/f03-account-management.md, S2-F03-STS-11 and S2-F03-STS-12).

import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";
import { randomBytes } from "node:crypto";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDb } from "@pocket-ledger/db";
import { runMigrations } from "@pocket-ledger/db/migrate";
import { SQL } from "bun";
import { sql } from "drizzle-orm";

import journal from "../../../packages/db/src/migrations/meta/_journal.json";

import { assertOwnedTestDatabase, testDatabaseUrl } from "./helpers";

/** A scratch database name is generated per test; only names matching this are ever dropped. */
const SCRATCH_NAME = /^pocket_ledger_test_mig_[0-9a-f]{16}$/;
/** Databases this run created (or attempted to create) and is therefore allowed to drop. */
const createdByThisRun = new Set<string>();
const MIGRATIONS = join(import.meta.dir, "../../../packages/db/src/migrations");

let scratchUrl: string;
let before0006: string | undefined;
let client: SQL;

/** A migrations folder holding only the journal entries up to 0005_payment_limit. */
async function migrationsUpTo0005() {
	const folder = await mkdtemp(join(tmpdir(), "pl-migrations-0005-"));
	const entries = journal.entries.filter((e) => e.idx <= 5);
	expect(entries.at(-1)?.tag).toBe("0005_payment_limit");
	await Bun.$`mkdir -p ${join(folder, "meta")}`.quiet();
	await writeFile(
		join(folder, "meta/_journal.json"),
		JSON.stringify({ ...journal, entries }),
	);
	for (const e of entries)
		await copyFile(
			join(MIGRATIONS, `${e.tag}.sql`),
			join(folder, `${e.tag}.sql`),
		);
	return folder;
}

async function withOwnedServer<T>(
	run: (owned: ReturnType<typeof createDb>) => Promise<T>,
) {
	const owned = createDb(testDatabaseUrl());
	try {
		await assertOwnedTestDatabase(owned);
		return await run(owned);
	} finally {
		await owned.$client.close();
	}
}

/** Drops only databases this run created, whose generated name passes the strict check. */
async function dropCreatedDatabases() {
	if (createdByThisRun.size === 0) return;
	await withOwnedServer(async (owned) => {
		for (const name of [...createdByThisRun]) {
			if (!SCRATCH_NAME.test(name))
				throw new Error("Refusing to drop a database with an unexpected name.");
			await owned.execute(
				sql.raw(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`),
			);
			createdByThisRun.delete(name);
		}
	});
}

async function cleanUp() {
	await client?.close().catch(() => {});
	client = undefined as unknown as SQL;
	if (before0006) await rm(before0006, { recursive: true, force: true });
	before0006 = undefined;
	await dropCreatedDatabases();
}

beforeEach(async () => {
	try {
		const name = `pocket_ledger_test_mig_${randomBytes(8).toString("hex")}`;
		if (!SCRATCH_NAME.test(name)) throw new Error("Unexpected scratch name.");
		const url = new URL(testDatabaseUrl());
		url.pathname = `/${name}`;
		scratchUrl = url.href;
		// Recorded before CREATE so an ambiguous failure is still cleaned up; the random
		// name cannot belong to anyone else, and no other name is ever dropped.
		createdByThisRun.add(name);
		await withOwnedServer((owned) =>
			owned.execute(sql.raw(`CREATE DATABASE ${name}`)),
		);
		before0006 = await migrationsUpTo0005();
		await runMigrations(scratchUrl, before0006);
		client = new SQL(scratchUrl, { max: 1 });
	} catch (error) {
		await cleanUp();
		throw error;
	}
});

afterEach(cleanUp);
afterAll(cleanUp);

const appliedMigrations = async () =>
	Number(
		(
			await client`select count(*)::int as n from drizzle.__drizzle_migrations`
		)[0].n,
	);
const nameIndexExists = async () =>
	(
		await client`select 1 from pg_indexes where indexname = 'accounts_owner_name_lower_unique'`
	).length === 1;
/** Every financial row, in a stable order, as plain text for an exact comparison. */
const snapshot = async () => ({
	users: await client`select id, email from users order by id`,
	accounts:
		await client`select id, owner_id, account_key, name, type, opening_amount_satang::text, opening_date::text from accounts order by id`,
	transactions:
		await client`select id, owner_id, form, primary_account_id, occurred_on::text, total_satang::text from transactions order by id`,
	allocations:
		await client`select id, transaction_id, account_id, amount_satang::text, position from transaction_allocations order by id`,
});

async function insertUser(email: string) {
	const [row] =
		await client`insert into users (email, display_name, password_hash, role) values (${email}, ${email}, 'not-a-real-hash', 'user') returning id`;
	return row.id as string;
}
async function insertAccount(
	ownerId: string,
	key: string,
	name: string,
	type = "CASH",
	opening = 0,
) {
	const [row] =
		await client`insert into accounts (owner_id, account_key, name, type, opening_amount_satang, opening_date) values (${ownerId}, ${key}, ${name}, ${type}::account_type, ${opening}, ${type === "CASH" ? "2026-11-01" : null}) returning id`;
	return row.id as string;
}
/** A Bank payment of 120.00 allocated to an expense account. */
async function insertPayment(ownerId: string, from: string, to: string) {
	const [tx] =
		await client`insert into transactions (owner_id, form, primary_account_id, occurred_on, total_satang) values (${ownerId}, 'PAYMENT', ${from}, '2026-11-10', 12000) returning id`;
	await client`insert into transaction_allocations (owner_id, transaction_id, account_id, amount_satang, position) values (${ownerId}, ${tx.id}, ${to}, 12000, 0)`;
}

/**
 * The PostgreSQL error at the bottom of the cause chain. Drizzle's wrapper quotes the
 * failed SQL, so assertions on it would only prove what the migration file contains.
 */
const databaseMessage = (error: unknown) => {
	let message = "";
	for (let e = error; e instanceof Error; e = e.cause) message = e.message;
	return message;
};

describe("S2-F03-STS-11 / S2-F03-AC-11 upgrading a database whose names conflict", () => {
	test("0006 stops with an actionable error, changes nothing, and succeeds after the documented remediation", async () => {
		expect(await appliedMigrations()).toBe(6);
		const alice = await insertUser("alice@example.test");
		const bob = await insertUser("bob@example.test");
		const bank = await insertAccount(alice, "bank", "Bank", "CASH", 100_000);
		const bankLower = await insertAccount(alice, "bank-2", "bank");
		const padded = await insertAccount(alice, "wallet", " Wallet ");
		const dining = await insertAccount(alice, "dining", "Dining", "EXPENSE");
		await insertAccount(bob, "bank", "Bank", "CASH", 50_000);
		await insertPayment(alice, bank, dining);
		const original = await snapshot();

		let failure: unknown;
		try {
			await runMigrations(scratchUrl);
		} catch (error) {
			failure = error;
		}
		expect(failure).toBeInstanceOf(Error);
		const text = databaseMessage(failure);
		// Clear and actionable: names the migration, both problems, every affected account
		// ID (not the names), and where the remediation is documented.
		expect(text).toContain("0006_account_names");
		expect(text).toContain("ignoring letter case");
		expect(text).toContain(bank);
		expect(text).toContain(bankLower);
		expect(text).toContain(padded);
		expect(text).toContain("f03-account-management.md");
		expect(text).not.toContain("Wallet");

		// Nothing changed: same rows, migration not recorded, index absent.
		expect(await snapshot()).toEqual(original);
		expect(await appliedMigrations()).toBe(6);
		expect(await nameIndexExists()).toBe(false);

		// Documented remediation: the owner chooses new names; the reviewed manual step
		// renames by account ID only. Transactions reference IDs and need no change.
		await client`update accounts set name = 'Bank (old)', updated_at = now() where id = ${bankLower}`;
		await client`update accounts set name = btrim(name), updated_at = now() where id = ${padded}`;
		await runMigrations(scratchUrl);

		expect(await appliedMigrations()).toBe(journal.entries.length);
		expect(await nameIndexExists()).toBe(true);
		const after = await snapshot();
		expect(after.transactions).toEqual(original.transactions);
		expect(after.allocations).toEqual(original.allocations);
		expect(after.users).toEqual(original.users);
		const names = Object.fromEntries(
			after.accounts.map((a: { id: string; name: string }) => [a.id, a.name]),
		);
		expect(names[bank]).toBe("Bank");
		expect(names[bankLower]).toBe("Bank (old)");
		expect(names[padded]).toBe("Wallet");
		expect(after.accounts).toHaveLength(original.accounts.length);
	});
});

describe("S2-F03-STS-12 / S2-F03-AC-11 clean upgrade from 0005", () => {
	test("a database with valid names migrates through 0006 with every row unchanged", async () => {
		const alice = await insertUser("alice@example.test");
		const bob = await insertUser("bob@example.test");
		const bank = await insertAccount(alice, "bank", "Bank", "CASH", 100_000);
		const dining = await insertAccount(alice, "dining", "Dining", "EXPENSE");
		await insertAccount(alice, "card", "Credit card", "LOAN_TAKEN");
		await insertAccount(bob, "bank", "Bank", "CASH", 50_000);
		await insertPayment(alice, bank, dining);
		const original = await snapshot();

		await runMigrations(scratchUrl);

		expect(await appliedMigrations()).toBe(journal.entries.length);
		expect(await nameIndexExists()).toBe(true);
		expect(await snapshot()).toEqual(original);
		// The new index now guards the upgraded data.
		await expect(insertAccount(alice, "bank-2", "BANK")).rejects.toThrow();
	});
});
