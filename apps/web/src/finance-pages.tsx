import { Link } from "@tanstack/react-router";
import {
	type FormEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";

import {
	type Account,
	type AccountType,
	ApiError,
	api,
	type HistoryFilter,
	type Transaction,
} from "./api";
import { bangkokToday } from "./finance";
import { HistoryFilterForm, isFiltered } from "./reports";

const accountTypeLabel: Record<Account["type"], string> = {
	CASH: "Cash",
	LOAN_GIVEN: "Loan given",
	LOAN_TAKEN: "Loan taken",
	INCOME: "Income",
	EXPENSE: "Expense",
};

function errorMessage(error: unknown, fallback: string) {
	return error instanceof ApiError ? error.message : fallback;
}

function PageNavigation() {
	return (
		<nav className="row page-navigation" aria-label="Financial pages">
			<Link to="/overview">Overview</Link>
			<Link to="/accounts">Accounts</Link>
			<Link to="/transactions/receive">Receive money</Link>
			<Link to="/transactions/new">Make a payment or record a charge</Link>
			<Link to="/transactions">Transaction history</Link>
			<Link to="/favourites">Favourites</Link>
			<Link to="/summary">Category summary</Link>
		</nav>
	);
}

function OpeningBalanceEditor({
	account,
	onSaved,
}: {
	account: Account;
	onSaved: (account: Account) => void;
}) {
	const [amount, setAmount] = useState(account.openingAmount);
	const [date, setDate] = useState(account.openingDate ?? bangkokToday());
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string>();
	const [status, setStatus] = useState<string>();

	const save = async (event: FormEvent) => {
		event.preventDefault();
		setError(undefined);
		setStatus(undefined);
		setSaving(true);
		try {
			await api.updateOpeningBalance(account.id, amount, date);
			const confirmed = await api.getAccount(account.id);
			onSaved(confirmed);
			setStatus("Opening balance saved and retrieved from the account record.");
		} catch (e) {
			setError(
				errorMessage(
					e,
					"The opening balance could not be confirmed. You may retry this update.",
				),
			);
		} finally {
			setSaving(false);
		}
	};

	return (
		<form className="opening-form" onSubmit={save}>
			<h3>Opening balance</h3>
			<label>
				Amount (THB)
				<input
					aria-label="Opening balance amount (THB)"
					inputMode="decimal"
					required
					value={amount}
					onChange={(event) => setAmount(event.target.value)}
				/>
			</label>
			<label>
				Effective date
				<input
					aria-label="Opening balance date"
					type="date"
					max={bangkokToday()}
					required
					value={date}
					onChange={(event) => setDate(event.target.value)}
				/>
			</label>
			{error && (
				<p className="error" role="alert">
					{error}
				</p>
			)}
			{status && (
				<p className="success" role="status">
					{status}
				</p>
			)}
			<button type="submit" disabled={saving}>
				{saving ? "Saving…" : "Save opening balance"}
			</button>
		</form>
	);
}

function PaymentLimitEditor({
	account,
	onSaved,
}: {
	account: Account;
	onSaved: (account: Account) => void;
}) {
	const [limit, setLimit] = useState(account.paymentLimit ?? "");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string>();
	const [status, setStatus] = useState<string>();

	const submit = async (next: string | null, success: string) => {
		setError(undefined);
		setStatus(undefined);
		setSaving(true);
		try {
			await api.updatePaymentLimit(account.id, next);
			const confirmed = await api.getAccount(account.id);
			onSaved(confirmed);
			setLimit(confirmed.paymentLimit ?? "");
			setStatus(success);
		} catch (e) {
			setError(
				errorMessage(
					e,
					"The payment limit could not be confirmed. You may retry this update.",
				),
			);
		} finally {
			setSaving(false);
		}
	};

	return (
		<form
			className="opening-form"
			onSubmit={(event: FormEvent) => {
				event.preventDefault();
				void submit(
					limit,
					"Payment limit saved and retrieved from the account record.",
				);
			}}
		>
			<h3>Payment limit</h3>
			<p className="muted">
				Current limit:{" "}
				{account.paymentLimit ? `฿${account.paymentLimit}` : "No limit"}
			</p>
			<label>
				Amount (THB)
				<input
					aria-label="Payment limit amount (THB)"
					inputMode="decimal"
					value={limit}
					onChange={(event) => setLimit(event.target.value)}
				/>
			</label>
			{error && (
				<p className="error" role="alert">
					{error}
				</p>
			)}
			{status && (
				<p className="success" role="status">
					{status}
				</p>
			)}
			<div className="row">
				<button type="submit" disabled={saving}>
					{saving ? "Saving…" : "Save payment limit"}
				</button>
				<button
					type="button"
					disabled={saving}
					onClick={() => void submit(null, "Payment limit cleared.")}
				>
					Clear payment limit
				</button>
			</div>
		</form>
	);
}

const ACCOUNT_TYPES: AccountType[] = [
	"CASH",
	"LOAN_GIVEN",
	"LOAN_TAKEN",
	"INCOME",
	"EXPENSE",
];
const MAX_ACCOUNT_NAME = 80;
const isBalanceType = (type: AccountType) =>
	type === "CASH" || type === "LOAN_GIVEN" || type === "LOAN_TAKEN";

/** Sprint 2 F-03: create an owned account of any of the five types. */
function CreateAccountForm({ onCreated }: { onCreated: () => void }) {
	const [name, setName] = useState("");
	const [type, setType] = useState<AccountType>("CASH");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string>();
	const [status, setStatus] = useState<string>();

	const save = async (event: FormEvent) => {
		event.preventDefault();
		setError(undefined);
		setStatus(undefined);
		if (!name.trim()) {
			setError(`Enter an account name of 1 to ${MAX_ACCOUNT_NAME} characters.`);
			return;
		}
		setSaving(true);
		try {
			await api.createAccount(name, type);
			setName("");
			setStatus("Account created.");
			onCreated();
		} catch (e) {
			setError(errorMessage(e, "The account could not be created. Try again."));
		} finally {
			setSaving(false);
		}
	};

	return (
		<form className="opening-form" onSubmit={save}>
			<h2>Create account</h2>
			<label>
				Account name
				<input
					aria-label="Account name"
					maxLength={MAX_ACCOUNT_NAME}
					required
					value={name}
					onChange={(event) => setName(event.target.value)}
				/>
			</label>
			<label>
				Account type
				<select
					aria-label="Account type"
					value={type}
					onChange={(event) => setType(event.target.value as AccountType)}
				>
					{ACCOUNT_TYPES.map((value) => (
						<option key={value} value={value}>
							{accountTypeLabel[value]}
						</option>
					))}
				</select>
			</label>
			{error && (
				<p className="error" role="alert">
					{error}
				</p>
			)}
			{status && (
				<p className="success" role="status">
					{status}
				</p>
			)}
			<button type="submit" disabled={saving}>
				{saving ? "Creating…" : "Create account"}
			</button>
		</form>
	);
}

/** Sprint 2 F-03: rename keeps the account ID, type, opening state and history links. */
function RenameAccountForm({
	account,
	onSaved,
}: {
	account: Account;
	onSaved: (account: Account) => void;
}) {
	const [name, setName] = useState(account.name);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string>();
	const [status, setStatus] = useState<string>();

	const save = async (event: FormEvent) => {
		event.preventDefault();
		setError(undefined);
		setStatus(undefined);
		setSaving(true);
		try {
			const updated = await api.renameAccount(account.id, name);
			onSaved(updated);
			setName(updated.name);
			setStatus("Account renamed.");
		} catch (e) {
			setError(errorMessage(e, "The account could not be renamed. Try again."));
		} finally {
			setSaving(false);
		}
	};

	return (
		<form className="opening-form" onSubmit={save}>
			<label>
				New name
				<input
					aria-label={`New name for ${account.name}`}
					maxLength={MAX_ACCOUNT_NAME}
					required
					value={name}
					onChange={(event) => setName(event.target.value)}
				/>
			</label>
			{error && (
				<p className="error" role="alert">
					{error}
				</p>
			)}
			{status && (
				<p className="success" role="status">
					{status}
				</p>
			)}
			<button
				type="submit"
				disabled={saving}
				aria-label={`Rename ${account.name}`}
			>
				{saving ? "Renaming…" : "Rename"}
			</button>
		</form>
	);
}

function AccountCard({
	account,
	onSaved,
}: {
	account: Account;
	onSaved: (account: Account) => void;
}) {
	// Cash accounts always offer the opening editor (Sprint 1); a Loan account offers it
	// while it was not initialized when the card first appeared.
	const [openingEditable] = useState(
		account.type === "CASH" ||
			(isBalanceType(account.type) && account.openingDate === null),
	);
	return (
		<article className="account-card">
			<div className="row account-heading">
				<h2>{account.name}</h2>
				<span className="badge">{accountTypeLabel[account.type]}</span>
			</div>
			<dl className="balance-list">
				<div>
					<dt>Current balance</dt>
					<dd>฿{account.balance}</dd>
				</div>
				<div>
					<dt>Opening balance</dt>
					<dd>฿{account.openingAmount}</dd>
				</div>
				<div>
					<dt>Opening date</dt>
					<dd>{account.openingDate ?? "Not set"}</dd>
				</div>
			</dl>
			{isBalanceType(account.type) && account.openingDate === null && (
				<p className="muted">
					Opening state not set: save an opening amount and date before using
					this account.
				</p>
			)}
			{openingEditable && (
				<OpeningBalanceEditor account={account} onSaved={onSaved} />
			)}
			{account.type === "LOAN_TAKEN" && (
				<PaymentLimitEditor account={account} onSaved={onSaved} />
			)}
			<RenameAccountForm account={account} onSaved={onSaved} />
		</article>
	);
}

export function AccountsPage() {
	const [accounts, setAccounts] = useState<Account[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string>();
	const loadActiveRef = useRef(false);

	const loadAccounts = useCallback(async () => {
		setLoading(true);
		setError(undefined);
		try {
			const value = await api.accounts();
			if (loadActiveRef.current) setAccounts(value);
		} catch (reason) {
			if (loadActiveRef.current)
				setError(
					errorMessage(reason, "Accounts could not be loaded. Try again."),
				);
		} finally {
			if (loadActiveRef.current) setLoading(false);
		}
	}, []);

	useEffect(() => {
		loadActiveRef.current = true;
		void loadAccounts();
		return () => {
			loadActiveRef.current = false;
		};
	}, [loadAccounts]);

	const updateAccount = (updated: Account) =>
		setAccounts((current) =>
			current.map((account) => (account.id === updated.id ? updated : account)),
		);

	return (
		<section className="card wide financial-page">
			<h1>Accounts</h1>
			<p className="muted">Balances and opening amounts for your accounts.</p>
			<PageNavigation />
			<CreateAccountForm onCreated={() => void loadAccounts()} />
			{loading && <p role="status">Loading accounts…</p>}
			{error && (
				<div>
					<p className="error" role="alert">
						{error}
					</p>
					<button type="button" onClick={() => void loadAccounts()}>
						Retry loading accounts
					</button>
				</div>
			)}
			{!loading && !error && accounts.length === 0 && (
				<p className="empty-state">
					No financial accounts are available for this User.
				</p>
			)}
			{accounts.length > 0 && (
				<div className="account-grid">
					{accounts.map((account) => (
						<AccountCard
							key={account.id}
							account={account}
							onSaved={updateAccount}
						/>
					))}
				</div>
			)}
		</section>
	);
}

type AllocationDraft = { accountId: string; amount: string };

/** RECEIVE allocation types allowed by the System SDS effect matrix (Sprint 2 F-04). */
const RECEIVE_LINE_TYPES: Account["type"][] = [
	"INCOME",
	"LOAN_GIVEN",
	"LOAN_TAKEN",
	"CASH",
];
const receiveLineAccounts = (value: Account[]) =>
	RECEIVE_LINE_TYPES.flatMap((type) =>
		value.filter((account) => account.type === type),
	);

export function ReceiveMoneyPage() {
	const [accounts, setAccounts] = useState<Account[]>([]);
	const [primaryAccountId, setPrimaryAccountId] = useState("");
	const [date, setDate] = useState(bangkokToday());
	const [total, setTotal] = useState("");
	const [allocations, setAllocations] = useState<AllocationDraft[]>([
		{ accountId: "", amount: "" },
	]);
	const [memo, setMemo] = useState("");
	const [loading, setLoading] = useState(true);
	const [submitting, setSubmitting] = useState(false);
	const submittingRef = useRef(false);
	const loadActiveRef = useRef(false);
	const [loadError, setLoadError] = useState<string>();
	const [error, setError] = useState<string>();
	const [status, setStatus] = useState<string>();
	const [saved, setSaved] = useState<Transaction>();
	const [lineAccounts, setLineAccounts] = useState<Account[]>([]);
	const [cashAccounts, setCashAccounts] = useState<Account[]>([]);

	const loadAccounts = useCallback(async () => {
		setLoading(true);
		setLoadError(undefined);
		try {
			const value = await api.accounts();
			if (!loadActiveRef.current) return;
			const cash = value.filter((account) => account.type === "CASH");
			const choices = receiveLineAccounts(value);
			const primary = cash[0]?.id ?? "";
			setAccounts(value);
			setCashAccounts(cash);
			setLineAccounts(choices);
			setPrimaryAccountId(primary);
			// The first line defaults to the first Income account (the Sprint 1 salary case).
			setAllocations([
				{
					accountId:
						choices.find((account) => account.id !== primary)?.id ?? "",
					amount: "",
				},
			]);
		} catch (reason) {
			if (loadActiveRef.current)
				setLoadError(
					errorMessage(reason, "Accounts could not be loaded. Try again."),
				);
		} finally {
			if (loadActiveRef.current) setLoading(false);
		}
	}, []);

	useEffect(() => {
		loadActiveRef.current = true;
		void loadAccounts();
		return () => {
			loadActiveRef.current = false;
		};
	}, [loadAccounts]);

	const updateTotal = (next: string) => {
		setTotal(next);
		setAllocations((current) =>
			current.map((line) => ({
				...line,
				amount: line.amount === total ? next : line.amount,
			})),
		);
	};

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		if (submittingRef.current) return;
		submittingRef.current = true;
		setError(undefined);
		setStatus(undefined);
		setSaved(undefined);
		setSubmitting(true);
		let created: Transaction;
		try {
			created = await api.createTransaction({
				form: "RECEIVE",
				primaryAccountId,
				date,
				total,
				allocations,
				...(memo.trim() ? { memo: memo.trim() } : {}),
			});
			setSaved(created);
		} catch (e) {
			if (e instanceof ApiError) setError(e.message);
			else
				setError(
					"We could not confirm whether the request was saved. Check transaction history before submitting again; automatic retry is disabled.",
				);
			submittingRef.current = false;
			setSubmitting(false);
			return;
		}

		try {
			const [verified, refreshed] = await Promise.all([
				api.getTransaction(created.id),
				api.accounts(),
			]);
			setSaved(verified);
			setAccounts(refreshed);
			setCashAccounts(refreshed.filter((account) => account.type === "CASH"));
			setLineAccounts(receiveLineAccounts(refreshed));
			setStatus("Saved transaction and verified it with a fresh history read.");
		} catch {
			setError(
				"The server accepted the receipt, but a fresh history or balance read failed. Check transaction history before submitting again.",
			);
		} finally {
			submittingRef.current = false;
			setSubmitting(false);
		}
	};

	const usedLineIds = new Set(allocations.map((line) => line.accountId));
	const lineChoices = lineAccounts.filter(
		(account) => account.id !== primaryAccountId,
	);
	const changePrimary = (next: string) => {
		setPrimaryAccountId(next);
		setAllocations((current) =>
			current.map((line) =>
				line.accountId === next ? { ...line, accountId: "" } : line,
			),
		);
	};

	return (
		<section className="card wide financial-page">
			<h1>Receive money</h1>
			<p className="muted">
				Record money received into your own cash account: income, new borrowing,
				a loan repaid to you, or a transfer from another cash account.
			</p>
			<PageNavigation />
			{loading && <p role="status">Loading accounts…</p>}
			{!loading && loadError && (
				<div>
					<p className="error" role="alert">
						{loadError}
					</p>
					<button type="button" onClick={() => void loadAccounts()}>
						Retry loading accounts
					</button>
				</div>
			)}
			{!loading &&
				!loadError &&
				(cashAccounts.length === 0 || lineAccounts.length < 2) && (
					<p className="empty-state">
						A Cash account and another Income, loan or Cash account are required
						before recording a receipt.
					</p>
				)}
			{!loading &&
				!loadError &&
				cashAccounts.length > 0 &&
				lineAccounts.length >= 2 && (
					<form className="transaction-form" onSubmit={submit}>
						<label>
							Cash account
							<select
								required
								value={primaryAccountId}
								onChange={(event) => changePrimary(event.target.value)}
							>
								{cashAccounts.map((account) => (
									<option key={account.id} value={account.id}>
										{account.name} · ฿{account.balance}
									</option>
								))}
							</select>
						</label>
						<label>
							Date received
							<input
								aria-label="Date received"
								type="date"
								required
								value={date}
								onChange={(event) => setDate(event.target.value)}
							/>
						</label>
						<label>
							Total received (THB)
							<input
								aria-label="Total received (THB)"
								inputMode="decimal"
								required
								value={total}
								onChange={(event) => updateTotal(event.target.value)}
							/>
						</label>
						<fieldset className="allocation-fieldset">
							<legend>Allocate receipt</legend>
							{allocations.map((line, index) => {
								const available = lineChoices.filter(
									(account) =>
										account.id === line.accountId ||
										!usedLineIds.has(account.id),
								);
								return (
									<div
										className="allocation-row"
										key={line.accountId || `line-${index}`}
									>
										<label>
											Allocation account
											<select
												required
												value={line.accountId}
												onChange={(event) =>
													setAllocations((current) =>
														current.map((item, i) =>
															i === index
																? { ...item, accountId: event.target.value }
																: item,
														),
													)
												}
											>
												<option value="">Choose…</option>
												{available.map((account) => (
													<option key={account.id} value={account.id}>
														{account.name} ({accountTypeLabel[account.type]})
													</option>
												))}
											</select>
										</label>
										<label>
											Allocation amount (THB)
											<input
												aria-label={`Allocation ${index + 1} amount (THB)`}
												inputMode="decimal"
												required
												value={line.amount}
												onChange={(event) =>
													setAllocations((current) =>
														current.map((item, i) =>
															i === index
																? { ...item, amount: event.target.value }
																: item,
														),
													)
												}
											/>
										</label>
										{allocations.length > 1 && (
											<button
												className="secondary"
												type="button"
												onClick={() =>
													setAllocations((current) =>
														current.filter((_, i) => i !== index),
													)
												}
											>
												Remove allocation {index + 1}
											</button>
										)}
									</div>
								);
							})}
							<button
								className="secondary"
								type="button"
								disabled={lineChoices.every((account) =>
									usedLineIds.has(account.id),
								)}
								onClick={() => {
									const next = lineChoices.find(
										(account) => !usedLineIds.has(account.id),
									);
									if (next)
										setAllocations((current) => [
											...current,
											{ accountId: next.id, amount: "" },
										]);
								}}
							>
								Add allocation
							</button>
							<p className="muted">
								Allocation amounts must add up exactly to the total. The server
								validates this before saving.
							</p>
						</fieldset>
						<label>
							Memo (optional)
							<input
								value={memo}
								maxLength={200}
								onChange={(event) => setMemo(event.target.value)}
							/>
						</label>
						{error && (
							<p className="error" role="alert">
								{error}
							</p>
						)}
						{status && (
							<p className="success" role="status">
								{status}
							</p>
						)}
						<button type="submit" disabled={submitting || Boolean(saved)}>
							{submitting ? "Saving…" : saved ? "Saved" : "Save receipt"}
						</button>
						{saved && (
							<p className="saved-record">
								Saved {saved.form.toLowerCase()} of ฿{saved.total} on{" "}
								{saved.date}.{" "}
								<Link to="/transactions">View transaction history</Link>
							</p>
						)}
					</form>
				)}
			{accounts.length > 0 && (
				<p className="muted">
					Your account records remain private to your User identity.
				</p>
			)}
		</section>
	);
}

export function TransactionHistoryPage() {
	const [accounts, setAccounts] = useState<Account[]>([]);
	const [transactions, setTransactions] = useState<Transaction[]>([]);
	const [selected, setSelected] = useState<Transaction>();
	const [loading, setLoading] = useState(true);
	const [loadingId, setLoadingId] = useState<string>();
	const [error, setError] = useState<string>();
	const [filtered, setFiltered] = useState(false);
	const [favouriteSaving, setFavouriteSaving] = useState(false);
	// The transaction the User most recently chose to view. A favourite failure or response for
	// another transaction must not touch the detail, or Correct/Duplicate would target it.
	const selectedIdRef = useRef<string>(undefined);
	// Incremented by every filter change and every detail request. A detail
	// response only applies while its sequence number is still the latest, so a
	// stale response cannot show a transaction the active filter excludes, and
	// the newest detail request always wins. A favourite update uses the same
	// sequence (see toggleFavourite).
	const detailSeqRef = useRef(0);

	// Latest row refresh per transaction; an older refresh must not replace a newer one.
	// A refresh is also dropped if a list read started after it, which is newer than it.
	const rowSeqRef = useRef(new Map<string, number>());
	const listEpochRef = useRef(0);
	const refreshRow = async (id: string) => {
		const seq = (rowSeqRef.current.get(id) ?? 0) + 1;
		rowSeqRef.current.set(id, seq);
		const epoch = listEpochRef.current;
		try {
			const fresh = await api.getTransaction(id);
			if (rowSeqRef.current.get(id) === seq && listEpochRef.current === epoch)
				setTransactions((current) =>
					current.map((row) => (row.id === id ? fresh : row)),
				);
		} catch {
			// The row stays as the newer read left it; the next load corrects it.
		}
	};

	const toggleFavourite = async (transaction: Transaction) => {
		setError(undefined);
		setFavouriteSaving(true);
		// The sequence when this update started. If it has not moved when the response
		// arrives, no detail read was issued meanwhile and the response is the newest state.
		const startSeq = detailSeqRef.current;
		try {
			const updated = await api.setFavourite(
				transaction.id,
				!transaction.favouritedAt,
			);
			const newest = detailSeqRef.current === startSeq;
			if (newest) {
				// No detail or list read was issued since this update started, so the response
				// is the newest state of the transaction: show it in the list.
				setTransactions((current) =>
					current.map((row) => (row.id === updated.id ? updated : row)),
				);
			} else {
				// A newer read was issued meanwhile. It may already show a correction this
				// response predates, so the response must not replace the row. A read issued
				// now follows the commit; it carries every field and replaces the row.
				void refreshRow(updated.id);
			}
			if (selectedIdRef.current === updated.id) {
				if (newest) {
					// Newest state: show it and invalidate older pending detail reads.
					detailSeqRef.current += 1;
					setLoadingId(undefined);
					setSelected(updated);
				} else {
					// The same reasoning for the detail: a read issued now is the latest request,
					// so it wins and carries every field.
					void viewDetail(updated.id);
				}
			}
		} catch (e) {
			if (selectedIdRef.current === transaction.id)
				setError(errorMessage(e, "The favourite could not be updated."));
		} finally {
			setFavouriteSaving(false);
		}
	};

	const applyFilter = async (filter: HistoryFilter) => {
		detailSeqRef.current += 1;
		listEpochRef.current += 1;
		selectedIdRef.current = undefined;
		setError(undefined);
		setSelected(undefined);
		setLoadingId(undefined);
		setTransactions([]);
		setLoading(true);
		setFiltered(isFiltered(filter));
		try {
			setTransactions(await api.transactions(filter));
		} catch (e) {
			setError(errorMessage(e, "Transaction history could not be loaded."));
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		let active = true;
		Promise.all([api.accounts(), api.transactions()])
			.then(
				([accountRows, transactionRows]) => {
					if (!active) return;
					setAccounts(accountRows);
					setTransactions(transactionRows);
				},
				(reason: unknown) => {
					if (active)
						setError(
							errorMessage(reason, "Transaction history could not be loaded."),
						);
				},
			)
			.finally(() => {
				if (active) setLoading(false);
			});
		return () => {
			active = false;
		};
	}, []);

	const viewDetail = async (transactionId: string) => {
		const seq = ++detailSeqRef.current;
		selectedIdRef.current = transactionId;
		setError(undefined);
		setLoadingId(transactionId);
		try {
			const detail = await api.getTransaction(transactionId);
			if (seq === detailSeqRef.current) setSelected(detail);
		} catch (e) {
			if (seq === detailSeqRef.current)
				setError(
					errorMessage(e, "The saved transaction detail could not be loaded."),
				);
		} finally {
			if (seq === detailSeqRef.current) setLoadingId(undefined);
		}
	};

	const accountName = (id: string) =>
		accounts.find((account) => account.id === id)?.name ??
		"Unavailable account";

	return (
		<section className="card wide financial-page">
			<h1>Transaction history</h1>
			<p className="muted">
				Your saved transactions and their account allocations.
			</p>
			<PageNavigation />
			{accounts.length > 0 && (
				<HistoryFilterForm
					accounts={accounts}
					busy={loading}
					onApply={applyFilter}
				/>
			)}
			{loading && <p role="status">Loading transaction history…</p>}
			{error && (
				<p className="error" role="alert">
					{error}
				</p>
			)}
			{!loading && !error && transactions.length === 0 && (
				<p className="empty-state">
					{filtered
						? "No transactions match these filters."
						: "No transactions have been recorded yet."}
				</p>
			)}
			{transactions.length > 0 && (
				<table>
					<thead>
						<tr>
							<th scope="col">Date</th>
							<th scope="col">Type</th>
							<th scope="col">Total</th>
							<th scope="col">Memo</th>
							<th scope="col">Details</th>
						</tr>
					</thead>
					<tbody>
						{transactions.map((transaction) => (
							<tr key={transaction.id}>
								<td>{transaction.date}</td>
								<td>
									{transaction.form === "RECEIVE" ? "Receive" : "Payment"}
								</td>
								<td>฿{transaction.total}</td>
								<td>{transaction.memo ?? "—"}</td>
								<td>
									<button
										type="button"
										className="secondary"
										disabled={loadingId === transaction.id}
										onClick={() => viewDetail(transaction.id)}
									>
										{loadingId === transaction.id
											? "Loading…"
											: `View ${transaction.date} transaction`}
									</button>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
			{selected && (
				<article
					className="detail-card"
					aria-labelledby="transaction-detail-title"
				>
					<h2 id="transaction-detail-title">Transaction detail</h2>
					<dl className="balance-list">
						<div>
							<dt>Type</dt>
							<dd>{selected.form}</dd>
						</div>
						<div>
							<dt>Date</dt>
							<dd>{selected.date}</dd>
						</div>
						<div>
							<dt>Primary account</dt>
							<dd>{accountName(selected.primaryAccountId)}</dd>
						</div>
						<div>
							<dt>Total</dt>
							<dd>฿{selected.total}</dd>
						</div>
						<div>
							<dt>Memo</dt>
							<dd>{selected.memo ?? "—"}</dd>
						</div>
						{selected.correctedAt && (
							<div>
								<dt>Last corrected</dt>
								<dd>
									<time dateTime={selected.correctedAt}>
										{new Date(selected.correctedAt).toLocaleString("en-GB", {
											timeZone: "Asia/Bangkok",
										})}
									</time>
								</dd>
							</div>
						)}
					</dl>
					<h3>Allocations</h3>
					<ul>
						{selected.allocations.map((allocation) => (
							<li key={allocation.accountId}>
								{accountName(allocation.accountId)} · ฿{allocation.amount}
							</li>
						))}
					</ul>
					<div className="row">
						<Link
							to="/transactions/$transactionId/correct"
							params={{ transactionId: selected.id }}
						>
							Correct this transaction
						</Link>
						<Link
							to="/transactions/$transactionId/duplicate"
							params={{ transactionId: selected.id }}
						>
							Duplicate as new transaction
						</Link>
						<button
							type="button"
							className="secondary"
							disabled={favouriteSaving}
							onClick={() => void toggleFavourite(selected)}
						>
							{selected.favouritedAt
								? "Remove from favourites"
								: "Mark as favourite"}
						</button>
					</div>
				</article>
			)}
		</section>
	);
}

/** F-08: the owner's favourite transactions; each can start a new editable entry. */
export function FavouritesPage() {
	const [accounts, setAccounts] = useState<Account[]>([]);
	const [favourites, setFavourites] = useState<Transaction[]>([]);
	const [loading, setLoading] = useState(true);
	const [savingId, setSavingId] = useState<string>();
	const [error, setError] = useState<string>();

	useEffect(() => {
		let active = true;
		Promise.all([api.accounts(), api.favourites()])
			.then(
				([accountRows, favouriteRows]) => {
					if (!active) return;
					setAccounts(accountRows);
					setFavourites(favouriteRows);
				},
				(reason: unknown) => {
					if (active)
						setError(errorMessage(reason, "Favourites could not be loaded."));
				},
			)
			.finally(() => {
				if (active) setLoading(false);
			});
		return () => {
			active = false;
		};
	}, []);

	const remove = async (id: string) => {
		setError(undefined);
		setSavingId(id);
		try {
			await api.setFavourite(id, false);
			setFavourites((current) => current.filter((t) => t.id !== id));
		} catch (e) {
			setError(errorMessage(e, "The favourite could not be removed."));
		} finally {
			setSavingId(undefined);
		}
	};

	const accountName = (id: string) =>
		accounts.find((account) => account.id === id)?.name ??
		"Unavailable account";

	return (
		<section className="card wide financial-page">
			<h1>Favourites</h1>
			<p className="muted">
				Start a new entry from a transaction you repeat often.
			</p>
			<PageNavigation />
			{loading && <p role="status">Loading favourites…</p>}
			{error && (
				<p className="error" role="alert">
					{error}
				</p>
			)}
			{!loading && !error && favourites.length === 0 && (
				<p className="empty-state">No favourites yet.</p>
			)}
			{favourites.length > 0 && (
				<ul className="history" aria-label="Favourite transactions">
					{favourites.map((t) => (
						<li key={t.id}>
							<div className="row spread">
								<span>
									{t.date} · {t.form === "RECEIVE" ? "Receive" : "Payment"} ·{" "}
									{accountName(t.primaryAccountId)}
								</span>
								<strong>฿{t.total}</strong>
							</div>
							{t.memo && <p className="muted">{t.memo}</p>}
							<div className="row">
								<Link
									to="/transactions/$transactionId/duplicate"
									params={{ transactionId: t.id }}
								>
									Start new entry
								</Link>
								<button
									type="button"
									className="secondary"
									disabled={savingId === t.id}
									onClick={() => void remove(t.id)}
								>
									Remove from favourites
								</button>
							</div>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
