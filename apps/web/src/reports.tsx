import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";

import {
	type MonthlyReport,
	type Account,
	ApiError,
	api,
	type CategorySummary,
	type CategoryTotal,
	type HistoryFilter,
} from "./api";
import { bangkokToday, money } from "./finance";

/** Sprint 2 F-06: history filter controls and the category summary page. */

const EMPTY_FILTER: HistoryFilter = {
	from: "",
	to: "",
	accountId: "",
	form: "",
	q: "",
};

export const isFiltered = (filter: HistoryFilter) =>
	Object.values(filter).some((value) => Boolean(value?.trim()));

export function HistoryFilterForm(props: {
	accounts: Account[];
	busy: boolean;
	onApply: (filter: HistoryFilter) => void;
}) {
	const [filter, setFilter] = useState<HistoryFilter>(EMPTY_FILTER);
	const set = (key: keyof HistoryFilter) => (value: string) =>
		setFilter((current) => ({ ...current, [key]: value }));
	const submit = (event: FormEvent) => {
		event.preventDefault();
		props.onApply(filter);
	};
	return (
		<form
			className="history-filter"
			aria-label="Filter transactions"
			onSubmit={submit}
		>
			<div className="row">
				<label>
					From
					<input
						type="date"
						value={filter.from}
						onChange={(e) => set("from")(e.target.value)}
					/>
				</label>
				<label>
					To
					<input
						type="date"
						value={filter.to}
						onChange={(e) => set("to")(e.target.value)}
					/>
				</label>
				<label>
					Account
					<select
						value={filter.accountId}
						onChange={(e) => set("accountId")(e.target.value)}
					>
						<option value="">All accounts</option>
						{props.accounts.map((account) => (
							<option key={account.id} value={account.id}>
								{account.name}
							</option>
						))}
					</select>
				</label>
				<label>
					Type
					<select
						value={filter.form}
						onChange={(e) => set("form")(e.target.value)}
					>
						<option value="">All types</option>
						<option value="RECEIVE">Receive</option>
						<option value="PAYMENT">Payment</option>
					</select>
				</label>
				<label>
					Memo contains
					<input
						value={filter.q}
						maxLength={100}
						onChange={(e) => set("q")(e.target.value)}
					/>
				</label>
			</div>
			<div className="row">
				<button type="submit" disabled={props.busy}>
					Apply filters
				</button>
				<button
					type="button"
					className="secondary"
					disabled={props.busy}
					onClick={() => {
						setFilter(EMPTY_FILTER);
						props.onApply(EMPTY_FILTER);
					}}
				>
					Clear filters
				</button>
			</div>
		</form>
	);
}

const firstOfMonth = () => `${bangkokToday().slice(0, 8)}01`;

function CategoryTable(props: {
	caption: string;
	group: { total: string; accounts: CategoryTotal[] };
}) {
	return (
		<table>
			<caption>{props.caption}</caption>
			<thead>
				<tr>
					<th scope="col">Account</th>
					<th scope="col">Total</th>
					<th scope="col">Lines</th>
				</tr>
			</thead>
			<tbody>
				{props.group.accounts.map((row) => (
					<tr key={row.accountId}>
						<th scope="row">{row.name}</th>
						<td>฿{money(row.total)}</td>
						<td>{row.lines}</td>
					</tr>
				))}
				<tr>
					<th scope="row">Total</th>
					<td>฿{money(props.group.total)}</td>
					<td>
						{props.group.accounts.reduce((sum, row) => sum + row.lines, 0)}
					</td>
				</tr>
			</tbody>
		</table>
	);
}

export function CategorySummaryPage() {
	const [from, setFrom] = useState(firstOfMonth);
	const [to, setTo] = useState(bangkokToday);
	const [summary, setSummary] = useState<CategorySummary>();
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string>();

	const show = async (event: FormEvent) => {
		event.preventDefault();
		setError(undefined);
		setSummary(undefined);
		setLoading(true);
		try {
			setSummary(await api.categorySummary(from, to));
		} catch (e) {
			setError(
				e instanceof ApiError
					? e.message
					: "The category summary could not be loaded.",
			);
		} finally {
			setLoading(false);
		}
	};

	return (
		<section className="card wide financial-page">
			<h1>Category summary</h1>
			<p className="muted">
				Income and expense totals for each of your accounts in a date range
				(both dates included).
			</p>
			<nav className="row page-navigation" aria-label="Financial pages">
				<Link to="/overview">Overview</Link>
				<Link to="/transactions">Transaction history</Link>
			</nav>
			<form className="row" onSubmit={show}>
				<label>
					From
					<input
						type="date"
						required
						value={from}
						onChange={(e) => setFrom(e.target.value)}
					/>
				</label>
				<label>
					To
					<input
						type="date"
						required
						value={to}
						onChange={(e) => setTo(e.target.value)}
					/>
				</label>
				<button type="submit" disabled={loading}>
					{loading ? "Loading…" : "Show summary"}
				</button>
			</form>
			{loading && <p role="status">Loading category summary…</p>}
			{error && (
				<p className="error" role="alert">
					{error}
				</p>
			)}
			{summary && (
				<>
					<p role="status">
						Summary for {summary.from} to {summary.to}.
					</p>
					<CategoryTable caption="Income by account" group={summary.income} />
					<CategoryTable caption="Expense by account" group={summary.expense} />
				</>
			)}
		</section>
	);
}

function ReportTable(props: {
	caption: string;
	rows: MonthlyReport["expenseByAccount"];
}) {
	return (
		<table>
			<caption>{props.caption}</caption>
			<thead>
				<tr>
					<th scope="col">Account</th>
					<th scope="col">Amount</th>
				</tr>
			</thead>
			<tbody>
				{props.rows.length === 0 && (
					<tr>
						<td colSpan={2}>No activity this month.</td>
					</tr>
				)}
				{props.rows.map((r) => (
					<tr key={r.accountId}>
						<td>{r.name}</td>
						<td>{money(r.amount)}</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

export function MonthlyReportPage() {
	const [month, setMonth] = useState(() => bangkokToday().slice(0, 7));
	const [report, setReport] = useState<MonthlyReport>();
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string>();

	const show = async (event: FormEvent) => {
		event.preventDefault();
		setError(undefined);
		setReport(undefined);
		setLoading(true);
		try {
			setReport(await api.monthlyReport(month));
		} catch (e) {
			setError(
				e instanceof ApiError
					? e.message
					: "The monthly report could not be loaded.",
			);
		} finally {
			setLoading(false);
		}
	};

	return (
		<section className="card wide financial-page">
			<h1>Monthly report</h1>
			<p className="muted">
				Income, expense and net for one month, compared with the previous month.
			</p>
			<nav className="row page-navigation" aria-label="Financial pages">
				<Link to="/overview">Overview</Link>
				<Link to="/summary">Category summary</Link>
			</nav>
			<form className="row" onSubmit={show}>
				<label>
					Month
					<input
						type="month"
						required
						value={month}
						max={bangkokToday().slice(0, 7)}
						onChange={(e) => setMonth(e.target.value)}
					/>
				</label>
				<button type="submit" disabled={loading}>
					{loading ? "Loading…" : "Show report"}
				</button>
			</form>
			{loading && <p role="status">Loading monthly report…</p>}
			{error && (
				<p className="error" role="alert">
					{error}
				</p>
			)}
			{report && (
				<>
					<p role="status">Report for {report.month}.</p>
					<p>
						Income{" "}
						<strong data-testid="report-income">{money(report.income)}</strong>{" "}
						(previous month {money(report.previous.income)})
					</p>
					<p>
						Expense{" "}
						<strong data-testid="report-expense">
							{money(report.expense)}
						</strong>{" "}
						(previous month {money(report.previous.expense)})
					</p>
					<p>
						Net <strong data-testid="report-net">{money(report.net)}</strong>
					</p>
					<ReportTable
						caption="Income by account"
						rows={report.incomeByAccount}
					/>
					<ReportTable
						caption="Expense by account"
						rows={report.expenseByAccount}
					/>
				</>
			)}
		</section>
	);
}
