export const E2E_USERS = {
	admin: {
		email: "admin@e2e.test",
		displayName: "E2E Admin",
		role: "administrator" as const,
		password: "e2e-admin-pass",
	},
	user: {
		email: "uma@e2e.test",
		displayName: "Uma",
		role: "user" as const,
		password: "e2e-user-pass",
	},
	payer: {
		email: "pat@e2e.test",
		displayName: "Pat",
		role: "user" as const,
		password: "e2e-payer-pass",
	},
	retry: {
		email: "rae@e2e.test",
		displayName: "Rae",
		role: "user" as const,
		password: "e2e-retry-pass",
	},
	/** Used only by the Lab 7 payment-limit journey (TEST-30). */
	limit: {
		email: "lena@e2e.test",
		displayName: "Lena",
		role: "user" as const,
		password: "e2e-limit-pass",
	},
	/** Used only by the Sprint 2 F-07 correction journey (TEST-F07-11). */
	corrector: {
		email: "cora@e2e.test",
		displayName: "Cora",
		role: "user" as const,
		password: "e2e-corrector-pass",
	},
	/** Used only by the Sprint 3 F-08 duplicate journey (TEST-F08-04). */
	duplicator: {
		email: "dana@e2e.test",
		displayName: "Dana",
		role: "user" as const,
		password: "e2e-duplicator-pass",
	},
	/** Used only by the Sprint 3 F-08 favourites journey (TEST-F08-14). */
	favourer: {
		email: "fern@e2e.test",
		displayName: "Fern",
		role: "user" as const,
		password: "e2e-favourer-pass",
	},
	/** Used only by the Sprint 3 F-08 delayed-response selection journey (TEST-F08-15). */
	selector: {
		email: "sel@e2e.test",
		displayName: "Sel",
		role: "user" as const,
		password: "e2e-selector-pass",
	},
	/** Used only by the Sprint 2 F-03 account management journey (S2-F03-STS-10). */
	accounts: {
		email: "acel@e2e.test",
		displayName: "Acel",
		role: "user" as const,
		password: "e2e-accounts-pass",
	},
	/** Used only by the BR-13 correction and duplicate submission-safety journeys (R10). */
	guard: {
		email: "gus@e2e.test",
		displayName: "Gus",
		role: "user" as const,
		password: "e2e-guard-pass",
	},
	/** Used only by the NFR-03 new-screen layout journey (R11). */
	layout: {
		email: "lia@e2e.test",
		displayName: "Lia",
		role: "user" as const,
		password: "e2e-layout-pass",
	},
	/** Used only by the Sprint 3 monthly report journey (TEST-S3-R-04). */
	monthly: {
		email: "mona@e2e.test",
		displayName: "Mona",
		role: "user" as const,
		password: "e2e-monthly-pass",
	},
	/** Used only by the Sprint 2 F-06 history filter and summary journey. */
	reporter: {
		email: "gia@e2e.test",
		displayName: "Gia",
		role: "user" as const,
		password: "e2e-reporter-pass",
	},
	/** Used only by the Sprint 2 F-04/F-05 transaction-flows journey (S2-TEST-14). */
	flows: {
		email: "fay@e2e.test",
		displayName: "Fay",
		role: "user" as const,
		password: "e2e-flows-pass",
	},
	/** Used only by the Lab 5 live-check receipt test (scripts/live-check.ts). */
	receipt: {
		email: "rex@e2e.test",
		displayName: "Rex",
		role: "user" as const,
		password: "e2e-receipt-pass",
	},
	/** Used only by the Lab 5 live-check lost-response test (scripts/live-check.ts). */
	lostResponse: {
		email: "lou@e2e.test",
		displayName: "Lou",
		role: "user" as const,
		password: "e2e-lost-response-pass",
	},
};

/** Extra accounts created for the flows user only (S2-TEST-14); opening 0.00 today. */
export const E2E_FLOW_ACCOUNTS = [
	{ key: "wallet", name: "Wallet", type: "CASH" },
	{ key: "loan-to-sam", name: "Loan to Sam", type: "LOAN_GIVEN" },
	{ key: "family-loan", name: "Family loan", type: "LOAN_TAKEN" },
] as const;
