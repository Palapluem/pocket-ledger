/**
 * Sprint 2 post-deployment checks against a deployed PocketLedger (Issue #68).
 *
 *   bun scripts/live-check-s2.ts record <outDir> --base <url>
 *       Creates a uniquely named synthetic dataset for User A and checks F-03 accounts, F-04/F-05
 *       flows, a rule rejection, F-06 filters and category summaries, F-07 in-place correction,
 *       ownership/Administrator access and Sprint 1 continuity. A durable receipt is written
 *       before the first write, so a rerun never duplicates anything.
 *   bun scripts/live-check-s2.ts verify <outDir> --base <url> [--commit <sha>]
 *       Read-only. Re-reads the recorded dataset (after a restart or redeploy) and checks that it
 *       persisted unchanged.
 *   bun scripts/live-check-s2.ts f08 <outDir> --base <url>
 *       F-08 favourite on/off and editable duplicate (Sprint 3 contract). Needs a complete `record`
 *       receipt. Skipped (exit 0, `RESULT: SKIPPED`) while the F-08 endpoints return 404.
 *
 * Credentials come only from environment variables and are never printed or written to disk:
 *   S2_LIVE_USER_A_EMAIL / S2_LIVE_USER_A_PASSWORD   synthetic User A (owns the dataset)
 *   S2_LIVE_USER_B_EMAIL / S2_LIVE_USER_B_PASSWORD   synthetic User B (ownership checks)
 *   S2_LIVE_ADMIN_EMAIL  / S2_LIVE_ADMIN_PASSWORD    synthetic Administrator
 *
 * Exit code: 0 all checks passed (or f08 skipped), 1 a check failed or the run stopped, 2 usage.
 */
import { randomBytes } from "node:crypto";
import {
	appendFileSync,
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";

// ---------------------------------------------------------------- arguments

const USAGE =
	"usage: bun scripts/live-check-s2.ts record|f08 <outDir> --base <url> | verify <outDir> --base <url> [--commit <sha>]";
const args = process.argv.slice(2);
const flag = (name: string) => {
	const i = args.indexOf(name);
	return i >= 0 ? args[i + 1] : undefined;
};
const [mode, outDir] = args;
const baseArg = flag("--base");
const expectedCommit = flag("--commit");
if (
	(mode !== "record" && mode !== "verify" && mode !== "f08") ||
	!outDir ||
	outDir.startsWith("--") ||
	!baseArg
) {
	console.error(USAGE);
	process.exit(2);
}
let BASE: string;
let ORIGIN: string;
try {
	const url = new URL(baseArg);
	ORIGIN = url.origin;
	BASE = ORIGIN;
} catch {
	console.error(`--base must be an absolute URL\n${USAGE}`);
	process.exit(2);
}
const need = (name: string) => {
	const value = process.env[name];
	if (!value) {
		console.error(`missing environment variable ${name}`);
		process.exit(2);
	}
	return value;
};
const creds = {
	a: [need("S2_LIVE_USER_A_EMAIL"), need("S2_LIVE_USER_A_PASSWORD")],
	b: [need("S2_LIVE_USER_B_EMAIL"), need("S2_LIVE_USER_B_PASSWORD")],
	admin: [need("S2_LIVE_ADMIN_EMAIL"), need("S2_LIVE_ADMIN_PASSWORD")],
} as const;
mkdirSync(outDir, { recursive: true });
const recordFile = join(outDir, "s2-record.json");
const f08File = join(outDir, "s2-f08.json");

// ---------------------------------------------------------------- reporting

const log: string[] = [];
const note = (line: string) => {
	log.push(`${new Date().toISOString()} ${line}`);
	console.log(line);
};
let total = 0;
let failures = 0;
/** Every assertion goes through here, so the PASS/FAIL lines and the final count agree. */
const check = (id: string, description: string, ok: boolean) => {
	total += 1;
	if (!ok) failures += 1;
	note(`${ok ? "PASS" : "FAIL"} ${id} ${description}`);
	return ok;
};

// ---------------------------------------------------------------- HTTP client

type Reply<T = unknown> = { status: number; body: T };
type Err = { code?: string; message?: string; field?: string };

class Client {
	private cookie = "";
	async login([email, password]: readonly [string, string]) {
		const res = await fetch(`${BASE}/api/session`, {
			method: "POST",
			headers: { "content-type": "application/json", origin: ORIGIN },
			body: JSON.stringify({ email, password }),
		});
		const set = res.headers.getSetCookie().map((c) => c.split(";")[0]);
		this.cookie = set.join("; ");
		const body = (await res.json().catch(() => ({}))) as { role?: string };
		return { status: res.status, role: body.role, cookie: set.length > 0 };
	}
	async call<T = unknown>(
		method: string,
		path: string,
		body?: unknown,
	): Promise<Reply<T>> {
		const res = await fetch(`${BASE}${path}`, {
			method,
			headers: {
				origin: ORIGIN,
				...(this.cookie ? { cookie: this.cookie } : {}),
				...(body === undefined ? {} : { "content-type": "application/json" }),
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		});
		const text = await res.text();
		let parsed: unknown = text;
		try {
			parsed = JSON.parse(text);
		} catch {}
		return { status: res.status, body: parsed as T };
	}
	get = <T = unknown>(path: string) => this.call<T>("GET", path);
}

// ---------------------------------------------------------------- domain types and helpers

type Account = {
	id: string;
	name: string;
	type: string;
	openingAmount: string;
	openingDate: string | null;
	balance: string;
	paymentLimit: string | null;
};
type Tx = {
	id: string;
	form: string;
	primaryAccountId: string;
	date: string;
	total: string;
	memo: string | null;
	correctedAt?: string | null;
	favouritedAt?: string | null;
	allocations: { accountId: string; amount: string }[];
};
type Summary = {
	income: string;
	expense: string;
	accounts: { id: string; name: string; balance: string }[];
};
type Categories = {
	income: { total: string; accounts: CategoryLine[] };
	expense: { total: string; accounts: CategoryLine[] };
};
type CategoryLine = {
	accountId: string;
	name: string;
	total: string;
	lines: number;
};

/** "1200.00" -> 120000n satang, without floating point. */
const satang = (value: string) => {
	const m = /^(-?)(\d+)\.(\d{2})$/.exec(value);
	if (!m) throw new Error("unexpected amount format");
	const minor = BigInt(m[2] ?? "0") * 100n + BigInt(m[3] ?? "0");
	return m[1] ? -minor : minor;
};
const bangkokDate = (instant: Date) =>
	new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(
		instant,
	);
const DAY = 86_400_000;
/** Key order never matters when comparing server DTOs. */
const canon = (v: unknown): string =>
	JSON.stringify(v, (_k, x) =>
		x && typeof x === "object" && !Array.isArray(x)
			? Object.fromEntries(
					Object.entries(x as Record<string, unknown>).sort(([p], [q]) =>
						p < q ? -1 : 1,
					),
				)
			: x,
	);
const sameSet = (a: string[], b: string[]) =>
	canon([...a].sort()) === canon([...b].sort());
/** F-08 adds `favouritedAt`; a null/absent value is the same state for comparison. */
const withoutFavourite = (t: Tx) => {
	const { favouritedAt: _drop, ...rest } = t;
	return rest;
};

// Account labels in the fixed order used by the expected-balance tables.
const LABELS = [
	"wallet",
	"savings",
	"salary",
	"food",
	"loanin",
	"loanout",
] as const;
type Label = (typeof LABELS)[number];
const TYPES: Record<Label, string> = {
	wallet: "CASH",
	savings: "CASH",
	salary: "INCOME",
	food: "EXPENSE",
	loanin: "LOAN_TAKEN",
	loanout: "LOAN_GIVEN",
};
/** Opening amounts set after creation (Income/Expense need none). */
const OPENING: Partial<Record<Label, string>> = {
	wallet: "1000.00",
	savings: "400.00",
	loanin: "0.00",
	loanout: "0.00",
};
/**
 * Expected balances, written out independently of the server and in the order of LABELS
 * [wallet, savings, salary, food, loanin, loanout]. Cash and Loan Given accounts hold
 * receivables/cash, Loan Taken holds debt, Income/Expense hold the running category total.
 */
const EXPECTED = {
	open: ["1000.00", "400.00", "0.00", "0.00", "0.00", "0.00"],
	t1: ["1500.00", "400.00", "500.00", "0.00", "0.00", "0.00"],
	t2: ["1800.00", "400.00", "500.00", "0.00", "300.00", "0.00"],
	t3: ["1900.00", "300.00", "500.00", "0.00", "300.00", "0.00"],
	t4: ["1700.00", "300.00", "500.00", "120.00", "300.00", "80.00"],
	t5: ["1550.00", "300.00", "500.00", "120.00", "150.00", "80.00"],
	t6: ["1500.00", "350.00", "500.00", "120.00", "150.00", "80.00"],
	t7: ["1530.00", "350.00", "500.00", "120.00", "150.00", "50.00"],
	t8: ["1530.00", "350.00", "500.00", "180.00", "210.00", "50.00"],
	corrected: ["1480.00", "350.00", "500.00", "210.00", "210.00", "70.00"],
	/** After the F-08 duplicate of t1 (RECEIVE 500.00) edited to 400.00. */
	duplicated: ["1880.00", "350.00", "900.00", "210.00", "210.00", "70.00"],
} as const;

type Receipt = {
	status: "pending" | "incomplete" | "complete";
	runId: string;
	startedAt: string;
	date: string;
	names: Record<Label, string>;
	renamed: string;
	accounts: Partial<Record<Label, string>>;
	transactions: Record<string, string>;
	baseline?: {
		accounts: Account[];
		transactions: Tx[];
		categories: CategoryLine[];
		filterIds: string[];
	};
	recordedAt?: string;
};
type F08Receipt = {
	status: "pending" | "incomplete" | "complete";
	runId: string;
	memo: string;
	startedAt: string;
	duplicateId?: string;
	duplicate?: Tx;
	accounts?: Account[];
	/** Bangkok date the duplicate was saved on (it counts in that day's category totals). */
	date: string;
};

const write = (file: string, value: unknown) => {
	const tmp = `${file}.tmp`;
	writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
	renameSync(tmp, file);
};
/**
 * Creates the receipt with O_EXCL: of two concurrent runs exactly one succeeds, the other gets
 * EEXIST and writes nothing. Returns false when the receipt already exists.
 */
const createExclusive = (file: string, value: unknown) => {
	try {
		writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" });
		return true;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
		throw error;
	}
};
/** Best-effort description of an existing receipt (it may still be being written). */
const receiptState = (file: string) => {
	try {
		const r = JSON.parse(readFileSync(file, "utf8")) as {
			status?: string;
			runId?: string;
		};
		return `status ${r.status}, run ${r.runId}`;
	} catch {
		return "being written by another run";
	}
};
const read = <T>(file: string): T | undefined =>
	existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as T) : undefined;

const A = new Client();
const B = new Client();
const ADMIN = new Client();
const anon = new Client();

class Stop extends Error {}
const must = (ok: boolean, why: string) => {
	if (!ok) throw new Stop(why);
};

async function signIn() {
	const health = await anon.get<{ database?: string; commit?: string }>(
		"/api/health",
	);
	note(
		`health: status ${health.status}, database ${health.body.database}, commit ${health.body.commit}`,
	);
	check(
		"S2-LC-00a",
		"health reports database ok",
		health.body.database === "ok",
	);
	if (expectedCommit)
		check(
			"S2-LC-00b",
			"running commit is the expected commit",
			health.body.commit === expectedCommit,
		);
	const a = await A.login(creds.a);
	must(
		check(
			"S2-LC-00c",
			"User A signs in as a user",
			a.status === 200 && a.role === "user" && a.cookie,
		),
		"User A sign-in failed",
	);
	if (mode === "verify") return;
	const b = await B.login(creds.b);
	must(
		check(
			"S2-LC-00d",
			"User B signs in as a user",
			b.status === 200 && b.role === "user" && b.cookie,
		),
		"User B sign-in failed",
	);
	const adm = await ADMIN.login(creds.admin);
	must(
		check(
			"S2-LC-00e",
			"Administrator signs in as administrator",
			adm.status === 200 && adm.role === "administrator" && adm.cookie,
		),
		"Administrator sign-in failed",
	);
}

const accountsOf = async () => (await A.get<Account[]>("/api/accounts")).body;
const balancesOf = async (ids: Partial<Record<Label, string>>) => {
	const list = await accountsOf();
	return LABELS.map(
		(l) => list.find((a) => a.id === ids[l])?.balance ?? "missing",
	);
};
const queryOf = (params: Record<string, string>) =>
	`/api/transactions?${new URLSearchParams(params).toString()}`;
const idsOf = (r: Reply<Tx[]>) =>
	Array.isArray(r.body) ? r.body.map((t) => t.id) : [];

// ---------------------------------------------------------------- record

async function record() {
	const runId = randomBytes(4).toString("hex");
	const realToday = bangkokDate(new Date());
	// Test-only: S2_LIVE_RECORD_DATE dates the dataset on an earlier day so the next-day F-08
	// case can be exercised without waiting. Never set it in production.
	const override = process.env.S2_LIVE_RECORD_DATE;
	if (override !== undefined)
		must(
			/^\d{4}-\d{2}-\d{2}$/.test(override) && override <= realToday,
			"S2_LIVE_RECORD_DATE must be a YYYY-MM-DD date not after today",
		);
	const today = override ?? realToday;
	const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - DAY)
		.toISOString()
		.slice(0, 10);
	const names = Object.fromEntries(
		LABELS.map((l) => [l, `S2 check ${runId} ${l}`]),
	) as Record<Label, string>;
	const renamed = `S2 check ${runId} savings renamed`;
	const memo = (n: string) => `S2 check ${runId} ${n}`;
	const receipt: Receipt = {
		status: "pending",
		runId,
		startedAt: new Date().toISOString(),
		date: today,
		names,
		renamed,
		accounts: {},
		transactions: {},
	};
	// Durable before the first write, created exclusively (O_EXCL): a rerun or a concurrent
	// run is refused here, before it sends any request that writes.
	if (!createExclusive(recordFile, receipt))
		throw new Stop(
			`${recordFile} already exists (${receiptState(recordFile)}). No data was written. The synthetic accounts and transactions of that run are named "S2 check <runId> ..."; inspect them there instead of rerunning. Remove the receipt by hand only after confirming that nothing it names can still commit.`,
		);
	note(`receipt pending, run ${runId}, date ${today}`);
	const save = () => write(recordFile, { ...receipt, status: "incomplete" });

	const before = await accountsOf();
	const sprint1Ids = before.map((a) => a.id);

	// ---- 1. accounts (F-03)
	const ids: Partial<Record<Label, string>> = receipt.accounts;
	for (const label of LABELS) {
		const res = await A.call<Account & Err>("POST", "/api/accounts", {
			name: names[label],
			type: TYPES[label],
		});
		const acc = res.body;
		check(
			`S2-LC-01-${label}`,
			`create ${TYPES[label]} account ${label}: 201, trimmed name, THB, opening 0.00 not set`,
			res.status === 201 &&
				acc.name === names[label] &&
				acc.type === TYPES[label] &&
				acc.openingAmount === "0.00" &&
				acc.openingDate === null &&
				acc.balance === "0.00",
		);
		must(res.status === 201, `account ${label} was not created`);
		ids[label] = acc.id;
		save();
	}
	const dup = await A.call<Err>("POST", "/api/accounts", {
		name: ` ${names.wallet.toUpperCase()} `,
		type: "CASH",
	});
	check(
		"S2-LC-01-dup",
		"duplicate name differing only in case: 409 DUPLICATE_NAME on field name",
		dup.status === 409 &&
			dup.body.code === "DUPLICATE_NAME" &&
			dup.body.field === "name",
	);
	check(
		"S2-LC-01-dup-nowrite",
		"rejected duplicate created no account",
		(await accountsOf()).length === before.length + LABELS.length,
	);

	// ---- 2/3. rule rejection before opening state, then opening state
	const walletId = ids.wallet as string;
	const savingsId = ids.savings as string;
	const salaryId = ids.salary as string;
	const foodId = ids.food as string;
	const loaninId = ids.loanin as string;
	const loanoutId = ids.loanout as string;
	const uninit = await A.call<Err>("POST", "/api/transactions", {
		form: "PAYMENT",
		primaryAccountId: walletId,
		date: today,
		total: "10.00",
		allocations: [{ accountId: foodId, amount: "10.00" }],
		memo: memo("uninitialized"),
	});
	check(
		"S2-LC-02-uninit",
		"a not-initialized account cannot be used: 422 INVALID_DATE",
		uninit.status === 422 && uninit.body.code === "INVALID_DATE",
	);
	for (const label of LABELS) {
		const amount = OPENING[label];
		if (amount === undefined) continue;
		const res = await A.call<Account>(
			"PUT",
			`/api/accounts/${ids[label]}/opening-balance`,
			{ amount, date: today },
		);
		check(
			`S2-LC-02-open-${label}`,
			`opening state of ${label} saved`,
			res.status === 200 && res.body.balance === amount,
		);
		must(res.status === 200, `opening state of ${label} was not saved`);
	}
	check(
		"S2-LC-02-open",
		"balances equal the opening amounts",
		canon(await balancesOf(ids)) === canon(EXPECTED.open),
	);

	// ---- 2. rename (F-03)
	const ren = await A.call<Account & Err>(
		"PATCH",
		`/api/accounts/${savingsId}`,
		{
			name: renamed,
		},
	);
	check(
		"S2-LC-01-rename",
		"rename keeps id, type, opening state and balance",
		ren.status === 200 &&
			ren.body.id === savingsId &&
			ren.body.name === renamed &&
			ren.body.type === "CASH" &&
			ren.body.openingAmount === "400.00" &&
			ren.body.openingDate === today &&
			ren.body.balance === "400.00",
	);

	// ---- 2. transactions (F-04/F-05)
	const tx = async (
		key: keyof typeof EXPECTED,
		what: string,
		body: Omit<Tx, "id" | "date" | "memo">,
	) => {
		const res = await A.call<Tx & Err>("POST", "/api/transactions", {
			...body,
			date: today,
			memo: memo(key),
		});
		const ok =
			res.status === 201 &&
			res.body.total === body.total &&
			res.body.form === body.form &&
			res.body.correctedAt === null;
		check(`S2-LC-03-${key}`, `${what}: 201`, ok);
		must(res.status === 201, `${key} was not created`);
		receipt.transactions[key] = res.body.id;
		save();
		check(
			`S2-LC-03-${key}-bal`,
			`${what}: balances equal the independent expected values`,
			canon(await balancesOf(ids)) === canon(EXPECTED[key]),
		);
	};
	await tx("t1", "RECEIVE salary into Cash", {
		form: "RECEIVE",
		primaryAccountId: walletId,
		total: "500.00",
		allocations: [{ accountId: salaryId, amount: "500.00" }],
	});
	await tx("t2", "RECEIVE new borrowing (Loan Taken)", {
		form: "RECEIVE",
		primaryAccountId: walletId,
		total: "300.00",
		allocations: [{ accountId: loaninId, amount: "300.00" }],
	});
	await tx("t3", "RECEIVE Cash transfer (sending Cash decreases)", {
		form: "RECEIVE",
		primaryAccountId: walletId,
		total: "100.00",
		allocations: [{ accountId: savingsId, amount: "100.00" }],
	});
	await tx("t4", "PAYMENT split Expense 120.00 + Loan Given 80.00", {
		form: "PAYMENT",
		primaryAccountId: walletId,
		total: "200.00",
		allocations: [
			{ accountId: foodId, amount: "120.00" },
			{ accountId: loanoutId, amount: "80.00" },
		],
	});
	await tx("t5", "PAYMENT loan repayment", {
		form: "PAYMENT",
		primaryAccountId: walletId,
		total: "150.00",
		allocations: [{ accountId: loaninId, amount: "150.00" }],
	});
	await tx("t6", "PAYMENT Cash transfer received", {
		form: "PAYMENT",
		primaryAccountId: walletId,
		total: "50.00",
		allocations: [{ accountId: savingsId, amount: "50.00" }],
	});
	await tx("t7", "RECEIVE repayment from Loan Given", {
		form: "RECEIVE",
		primaryAccountId: walletId,
		total: "30.00",
		allocations: [{ accountId: loanoutId, amount: "30.00" }],
	});
	await tx("t8", "PAYMENT charge to Loan Taken", {
		form: "PAYMENT",
		primaryAccountId: loaninId,
		total: "60.00",
		allocations: [{ accountId: foodId, amount: "60.00" }],
	});
	const tid = receipt.transactions as Record<string, string>;

	// ---- 3. one rule rejection, then nothing changed
	const mine = memo("");
	const listBefore = await A.get<Tx[]>(queryOf({ q: runId }));
	const rejected = await A.call<Err>("POST", "/api/transactions", {
		form: "PAYMENT",
		primaryAccountId: walletId,
		date: today,
		total: "999999.00",
		allocations: [{ accountId: foodId, amount: "999999.00" }],
		memo: memo("rejected"),
	});
	check(
		"S2-LC-04-reject",
		"payment over the Cash balance: 422 INSUFFICIENT_BALANCE",
		rejected.status === 422 && rejected.body.code === "INSUFFICIENT_BALANCE",
	);
	const listAfter = await A.get<Tx[]>(queryOf({ q: runId }));
	check(
		"S2-LC-04-nochange",
		"after the rejection no transaction was added and balances are unchanged",
		canon(listAfter.body) === canon(listBefore.body) &&
			canon(await balancesOf(ids)) === canon(EXPECTED.t8),
	);
	note(`dataset memo prefix: "${mine.trim()}"`);

	// ---- 4. history filters (F-06)
	const allIds = Object.values(tid);
	const f = async (
		label: string,
		params: Record<string, string>,
		want: string[],
	) => {
		const r = await A.get<Tx[]>(queryOf(params));
		check(
			`S2-LC-05-${label}`,
			`history filter ${canon(Object.keys(params))} returns exactly the created records`,
			r.status === 200 && sameSet(idsOf(r), want),
		);
		return r;
	};
	await f("memo", { q: runId }, allIds);
	await f("memo-case", { q: runId.toUpperCase() }, allIds);
	await f("date", { q: runId, from: today, to: today }, allIds);
	await f("past", { q: runId, from: yesterday, to: yesterday }, []);
	await f("account", { q: runId, accountId: foodId }, [
		tid.t4,
		tid.t8,
	] as string[]);
	await f(
		"account-wallet",
		{ q: runId, accountId: walletId },
		["t1", "t2", "t3", "t4", "t5", "t6", "t7"].map((k) => tid[k] as string),
	);
	await f(
		"form",
		{ q: runId, form: "RECEIVE" },
		["t1", "t2", "t3", "t7"].map((k) => tid[k] as string),
	);
	const categories = async (food: string, label: string) => {
		const res = await A.get<Categories>(
			`/api/summary/categories?from=${today}&to=${today}`,
		);
		const c = res.body;
		const line = (g: CategoryLine[], id: string) =>
			g.find((x) => x.accountId === id);
		const sum = (g: CategoryLine[]) =>
			g.reduce((s, x) => s + satang(x.total), 0n);
		const flat = res.status === 200;
		check(
			`S2-LC-05-cat-${label}`,
			`category summary: salary 500.00/1 line, food ${food}/2 lines, loan accounts absent`,
			flat &&
				line(c.income.accounts, salaryId)?.total === "500.00" &&
				line(c.income.accounts, salaryId)?.lines === 1 &&
				line(c.expense.accounts, foodId)?.total === food &&
				line(c.expense.accounts, foodId)?.lines === 2 &&
				![walletId, loaninId, loanoutId].some(
					(id) => line(c.income.accounts, id) || line(c.expense.accounts, id),
				),
		);
		const totals = await A.get<Summary>(
			`/api/summary?from=${today}&to=${today}`,
		);
		check(
			`S2-LC-05-cat-${label}-totals`,
			"category group totals equal the sum of their accounts and /api/summary income/expense",
			flat &&
				satang(c.income.total) === sum(c.income.accounts) &&
				satang(c.expense.total) === sum(c.expense.accounts) &&
				c.income.total === totals.body.income &&
				c.expense.total === totals.body.expense,
		);
		return res.body;
	};
	await categories("180.00", "before");

	// ---- 5. in-place correction (F-07)
	const detail = (id: string) => A.get<Tx & Err>(`/api/transactions/${id}`);
	const t4Before = (await detail(tid.t4 as string)).body;
	const correction = {
		form: "PAYMENT",
		primaryAccountId: walletId,
		date: today,
		total: "250.00",
		allocations: [
			{ accountId: foodId, amount: "150.00" },
			{ accountId: loanoutId, amount: "100.00" },
		],
		memo: memo("t4 corrected"),
	};
	const bad = await A.call<Err>("PUT", `/api/transactions/${tid.t4}`, {
		...correction,
		allocations: [
			{ accountId: foodId, amount: "150.00" },
			{ accountId: loanoutId, amount: "50.00" },
		],
	});
	check(
		"S2-LC-06-invalid",
		"invalid correction (allocations do not add up): 422 ALLOCATION_MISMATCH",
		bad.status === 422 && bad.body.code === "ALLOCATION_MISMATCH",
	);
	const formChange = await A.call<Err>("PUT", `/api/transactions/${tid.t4}`, {
		...correction,
		form: "RECEIVE",
	});
	check(
		"S2-LC-06-form",
		"changing the form is rejected: 422 FORM_CHANGE_NOT_ALLOWED",
		formChange.status === 422 &&
			formChange.body.code === "FORM_CHANGE_NOT_ALLOWED",
	);
	check(
		"S2-LC-06-invalid-nochange",
		"after the invalid corrections the transaction and balances are unchanged",
		canon((await detail(tid.t4 as string)).body) === canon(t4Before) &&
			canon(await balancesOf(ids)) === canon(EXPECTED.t8),
	);
	const fixed = await A.call<Tx & Err>(
		"PUT",
		`/api/transactions/${tid.t4}`,
		correction,
	);
	check(
		"S2-LC-06-correct",
		"correction in place: 200, same id, new total and allocations, correctedAt set",
		fixed.status === 200 &&
			fixed.body.id === tid.t4 &&
			fixed.body.total === "250.00" &&
			typeof fixed.body.correctedAt === "string" &&
			canon(
				[...fixed.body.allocations].sort((p, q) =>
					p.accountId < q.accountId ? -1 : 1,
				),
			) ===
				canon(
					[
						{ accountId: foodId, amount: "150.00" },
						{ accountId: loanoutId, amount: "100.00" },
					].sort((p, q) => (p.accountId < q.accountId ? -1 : 1)),
				),
	);
	check(
		"S2-LC-06-balances",
		"balances recomputed after the correction",
		canon(await balancesOf(ids)) === canon(EXPECTED.corrected),
	);
	check(
		"S2-LC-06-single",
		"history still holds exactly one entry per created transaction",
		sameSet(idsOf(await A.get<Tx[]>(queryOf({ q: runId }))), allIds),
	);
	const catAfter = await categories("210.00", "after");

	// ---- 6. ownership and Administrator access
	const own = async (id: string, what: string, r: Reply<Err>, status: number) =>
		check(`S2-LC-07-${id}`, `${what}: ${status}`, r.status === status);
	const nameBefore = (await accountsOf()).find((a) => a.id === savingsId)?.name;
	own(
		"b-detail",
		"User B reads A's transaction",
		await B.get<Err>(`/api/transactions/${tid.t1}`),
		404,
	);
	own(
		"b-correct",
		"User B corrects A's transaction",
		await B.call<Err>("PUT", `/api/transactions/${tid.t1}`, {
			...correction,
			memo: "intruder",
		}),
		404,
	);
	own(
		"b-rename",
		"User B renames A's account",
		await B.call<Err>("PATCH", `/api/accounts/${savingsId}`, {
			name: "intruder",
		}),
		404,
	);
	const bList = await B.get<Account[]>("/api/accounts");
	check(
		"S2-LC-07-b-list",
		"User B's account list holds none of A's accounts",
		bList.status === 200 &&
			!bList.body.some(
				(a) => ids[LABELS[0]] === a.id || Object.values(ids).includes(a.id),
			),
	);
	check(
		"S2-LC-07-a-intact",
		"A's transaction, account name and balances are unchanged by User B",
		(await accountsOf()).find((a) => a.id === savingsId)?.name === nameBefore &&
			(await detail(tid.t1 as string)).body.memo === memo("t1") &&
			canon(await balancesOf(ids)) === canon(EXPECTED.corrected),
	);
	for (const [id, path] of [
		["accounts", "/api/accounts"],
		["transactions", "/api/transactions"],
		["detail", `/api/transactions/${tid.t1}`],
		["summary", "/api/summary"],
		["categories", `/api/summary/categories?from=${today}&to=${today}`],
	] as const)
		own(
			`admin-${id}`,
			`Administrator GET ${id}`,
			await ADMIN.get<Err>(path),
			403,
		);
	own(
		"anon",
		"anonymous GET /api/accounts",
		await anon.get<Err>("/api/accounts"),
		401,
	);

	// ---- 7. Sprint 1 continuity
	const final = await accountsOf();
	const starterNames = ["Bank", "Credit card", "Salary", "Dining", "Groceries"];
	const summary = await A.get<Summary>("/api/summary");
	check(
		"S2-LC-08-starter",
		"the Sprint 1 starter accounts are listed with an opening date",
		starterNames.every((n) =>
			final.some((a) => a.name === n && a.openingDate !== null),
		),
	);
	check(
		"S2-LC-08-existing",
		"every account that existed before this run is unchanged",
		before.every((b) => canon(final.find((a) => a.id === b.id)) === canon(b)) &&
			sprint1Ids.length === before.length,
	);
	check(
		"S2-LC-08-dashboard",
		"dashboard summary 200: balances equal the account list, income/expense are two-decimal amounts",
		summary.status === 200 &&
			/^\d+\.\d{2}$/.test(summary.body.income) &&
			/^\d+\.\d{2}$/.test(summary.body.expense) &&
			final.every(
				(a) =>
					summary.body.accounts.find((s) => s.id === a.id)?.balance ===
					a.balance,
			),
	);
	check(
		"S2-LC-08-anon",
		"anonymous /api/summary is 401",
		(await anon.get("/api/summary")).status === 401,
	);

	// ---- baseline for verify
	if (failures === 0) {
		const txs = await Promise.all(
			allIds.map(async (id) => (await detail(id)).body as Tx),
		);
		write(recordFile, {
			...receipt,
			status: "complete",
			recordedAt: new Date().toISOString(),
			baseline: {
				accounts: final.filter((a) => Object.values(ids).includes(a.id)),
				transactions: txs,
				categories: [
					...catAfter.income.accounts,
					...catAfter.expense.accounts,
				].filter((l) => l.accountId === salaryId || l.accountId === foodId),
				filterIds: idsOf(await A.get<Tx[]>(queryOf({ q: runId }))),
			},
		} satisfies Receipt);
		note("receipt complete: baseline stored for `verify`");
	} else note("receipt stays incomplete because a check failed");
}

// ---------------------------------------------------------------- verify

async function verify() {
	const receipt = read<Receipt>(recordFile);
	must(!!receipt, `${recordFile} does not exist; run \`record\` first`);
	const r = receipt as Receipt;
	must(
		r.status === "complete" && !!r.baseline,
		`${recordFile} is ${r.status}, not a complete baseline`,
	);
	const base = r.baseline as NonNullable<Receipt["baseline"]>;
	const f08 = read<F08Receipt>(f08File);
	const afterF08 = f08?.status === "complete" && f08.accounts && f08.duplicate;
	const wantAccounts = afterF08 ? (f08.accounts as Account[]) : base.accounts;
	note(
		`verifying run ${r.runId}${afterF08 ? " including the F-08 duplicate" : ""}`,
	);
	for (const want of wantAccounts) {
		const got = await A.get<Account>(`/api/accounts/${want.id}`);
		check(
			`S2-LC-V-acc-${want.id.slice(0, 8)}`,
			`account "${want.name.slice(r.runId.length + 9)}" persisted unchanged (name, type, opening, balance)`,
			got.status === 200 && canon(got.body) === canon(want),
		);
	}
	const wantTx = [
		...base.transactions,
		...(afterF08 ? [f08.duplicate as Tx] : []),
	];
	for (const want of wantTx) {
		const got = await A.get<Tx>(`/api/transactions/${want.id}`);
		check(
			`S2-LC-V-tx-${want.id.slice(0, 8)}`,
			"transaction persisted unchanged (id, total, allocations, memo, correctedAt)",
			got.status === 200 &&
				canon(withoutFavourite(got.body)) === canon(withoutFavourite(want)),
		);
	}
	const filtered = await A.get<Tx[]>(queryOf({ q: r.runId }));
	check(
		"S2-LC-V-filter",
		"the memo filter returns exactly the recorded records",
		filtered.status === 200 &&
			sameSet(
				idsOf(filtered),
				wantTx.map((t) => t.id),
			),
	);
	const cats = await A.get<Categories>(
		`/api/summary/categories?from=${r.date}&to=${r.date}`,
	);
	const lines = [
		...(cats.body.income?.accounts ?? []),
		...(cats.body.expense?.accounts ?? []),
	];
	// The duplicate counts on its own date: with the record date it adds to the original
	// salary line; on another day it forms a separate line checked below.
	const dupDate = afterF08 ? (f08.date ?? f08.duplicate?.date) : undefined;
	const sameDay = dupDate === r.date;
	const wantLines =
		afterF08 && sameDay
			? base.categories.map((l) =>
					l.accountId === r.accounts.salary
						? { ...l, total: "900.00", lines: 2 }
						: l,
				)
			: base.categories;
	check(
		"S2-LC-V-categories",
		"category summary lines of the dataset are unchanged",
		cats.status === 200 &&
			wantLines.every(
				(w) =>
					canon(lines.find((l) => l.accountId === w.accountId)) === canon(w),
			),
	);
	if (afterF08 && !sameDay) {
		const dupCats = await A.get<Categories>(
			`/api/summary/categories?from=${dupDate}&to=${dupDate}`,
		);
		const line = dupCats.body.income?.accounts.find(
			(l) => l.accountId === r.accounts.salary,
		);
		check(
			"S2-LC-V-categories-duplicate",
			`the duplicate counts on its own date ${dupDate}: salary 400.00 / 1 line`,
			dupCats.status === 200 && line?.total === "400.00" && line.lines === 1,
		);
	}
	const dash = await A.get<Summary>("/api/summary");
	check(
		"S2-LC-V-dashboard",
		"dashboard balances of the dataset equal the recorded balances",
		dash.status === 200 &&
			wantAccounts.every(
				(w) =>
					dash.body.accounts.find((a) => a.id === w.id)?.balance === w.balance,
			),
	);
}

// ---------------------------------------------------------------- f08

async function f08() {
	const receipt = read<Receipt>(recordFile);
	must(
		receipt?.status === "complete",
		`${recordFile} is not a complete \`record\` receipt; run \`record\` first`,
	);
	const r = receipt as Receipt;
	const t1 = r.transactions.t1 as string;
	const probe = await A.get<Err>("/api/favourites");
	if (probe.status === 404) {
		note(
			"SKIP S2-LC-F08 GET /api/favourites is 404: the F-08 endpoints are not deployed",
		);
		return "skipped" as const;
	}
	// Exclusive creation before any F-08 write: a rerun or a concurrent run is refused.
	const today = bangkokDate(new Date());
	const memo = `S2 check ${r.runId} t9 duplicate`;
	const file: F08Receipt = {
		status: "pending",
		runId: r.runId,
		memo,
		startedAt: new Date().toISOString(),
		date: today,
	};
	if (!createExclusive(f08File, file))
		throw new Stop(
			`${f08File} already exists (${receiptState(f08File)}). The duplicate was not created again.`,
		);
	const ids = r.accounts;
	const wantBefore = (await A.get<Tx>(`/api/transactions/${t1}`)).body;
	const balances0 = canon(await balancesOf(ids));
	check(
		"S2-LC-F08-01",
		"GET /api/favourites: 200 and the dataset starts without favourites",
		probe.status === 200 &&
			Array.isArray(probe.body) &&
			!(probe.body as Tx[]).some((t) => t.id === t1),
	);
	const put1 = await A.call<Tx>("PUT", `/api/transactions/${t1}/favourite`);
	check(
		"S2-LC-F08-02",
		"mark as favourite: 200 with favouritedAt set",
		put1.status === 200 && typeof put1.body.favouritedAt === "string",
	);
	const put2 = await A.call<Tx>("PUT", `/api/transactions/${t1}/favourite`);
	check(
		"S2-LC-F08-03",
		"marking again is idempotent (favouritedAt unchanged)",
		put2.status === 200 && put2.body.favouritedAt === put1.body.favouritedAt,
	);
	const list = await A.get<Tx[]>("/api/favourites");
	check(
		"S2-LC-F08-04",
		"the favourites list holds the transaction with its current values",
		list.status === 200 &&
			canon(
				withoutFavourite((list.body.find((t) => t.id === t1) ?? {}) as Tx),
			) === canon(withoutFavourite(wantBefore)),
	);
	check(
		"S2-LC-F08-05",
		"favouriting changed no balance",
		canon(await balancesOf(ids)) === balances0,
	);
	const bFav = await B.call<Err>("PUT", `/api/transactions/${t1}/favourite`);
	const bList = await B.get<Tx[]>("/api/favourites");
	check(
		"S2-LC-F08-06",
		"User B cannot favourite A's transaction (404) and sees none in the list",
		bFav.status === 404 &&
			bList.status === 200 &&
			!bList.body.some((t) => t.id === t1),
	);
	check(
		"S2-LC-F08-07",
		"Administrator favourites list is 403",
		(await ADMIN.get("/api/favourites")).status === 403,
	);
	const del1 = await A.call<Tx>("DELETE", `/api/transactions/${t1}/favourite`);
	const del2 = await A.call<Tx>("DELETE", `/api/transactions/${t1}/favourite`);
	check(
		"S2-LC-F08-08",
		"unmark: 200, favouritedAt null, repeating is idempotent",
		del1.status === 200 &&
			del1.body.favouritedAt === null &&
			del2.status === 200 &&
			del2.body.favouritedAt === null,
	);

	// Editable duplicate: built from the detail read, saved through the normal POST.
	const draft = {
		form: wantBefore.form,
		primaryAccountId: wantBefore.primaryAccountId,
		date: today,
		total: "400.00",
		allocations: wantBefore.allocations.map((l) => ({
			accountId: l.accountId,
			amount: "400.00",
		})),
		memo,
	};
	check(
		"S2-LC-F08-09",
		"duplicate prefill from the original: same form, primary account and allocation account",
		draft.form === "RECEIVE" &&
			draft.primaryAccountId === ids.wallet &&
			draft.allocations.length === 1 &&
			draft.allocations[0]?.accountId === ids.salary,
	);
	const created = await A.call<Tx & Err>("POST", "/api/transactions", draft);
	check(
		"S2-LC-F08-10",
		"saving the edited duplicate: 201, new id, correctedAt null",
		created.status === 201 &&
			created.body.id !== t1 &&
			created.body.correctedAt === null &&
			created.body.total === "400.00",
	);
	must(created.status === 201, "the duplicate was not created");
	write(f08File, {
		...file,
		status: "incomplete",
		duplicateId: created.body.id,
	});
	check(
		"S2-LC-F08-11",
		"the original is unchanged and the balances include both transactions",
		canon(
			withoutFavourite((await A.get<Tx>(`/api/transactions/${t1}`)).body),
		) === canon(withoutFavourite(wantBefore)) &&
			canon(await balancesOf(ids)) === canon(EXPECTED.duplicated),
	);
	const dupCats = await A.get<Categories>(
		`/api/summary/categories?from=${today}&to=${today}`,
	);
	const salaryLine = dupCats.body.income?.accounts.find(
		(l) => l.accountId === ids.salary,
	);
	check(
		"S2-LC-F08-12",
		`category summary on the duplicate date ${today} counts the duplicate (salary ${today === r.date ? "900.00 / 2 lines" : "400.00 / 1 line"})`,
		dupCats.status === 200 &&
			(today === r.date
				? salaryLine?.total === "900.00" && salaryLine.lines === 2
				: salaryLine?.total === "400.00" && salaryLine.lines === 1),
	);
	if (failures === 0) {
		const duplicate = (await A.get<Tx>(`/api/transactions/${created.body.id}`))
			.body;
		const accounts = (await accountsOf()).filter((a) =>
			Object.values(ids).includes(a.id),
		);
		write(f08File, {
			...file,
			status: "complete",
			duplicateId: created.body.id,
			duplicate,
			accounts,
		});
		note("F-08 receipt complete: `verify` now includes the duplicate");
	}
	return "ran" as const;
}

// ---------------------------------------------------------------- main

let stopped = false;
let skipped = false;
try {
	await signIn();
	if (mode === "record") await record();
	else if (mode === "verify") await verify();
	else skipped = (await f08()) === "skipped";
} catch (error) {
	note(
		`STOPPED: ${error instanceof Stop ? error.message : `unexpected error (${error instanceof Error ? error.name : "unknown"})`}`,
	);
	stopped = true;
} finally {
	const passed = total - failures;
	const ok = failures === 0 && !stopped;
	note(
		skipped && ok
			? "RESULT: SKIPPED (F-08 endpoints not deployed)"
			: ok
				? `RESULT: PASS (${passed}/${total} checks)`
				: `RESULT: FAIL (${passed}/${total} checks passed${stopped ? "; run stopped early" : ""})`,
	);
	process.exitCode = ok ? 0 : 1;
	appendFileSync(join(outDir, `s2-${mode}-log.txt`), `${log.join("\n")}\n`);
}
