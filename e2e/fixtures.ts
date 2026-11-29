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
	/** Used only by the Sprint 2 F-03 account management journey (S2-F03-STS-10). */
	accounts: {
		email: "acel@e2e.test",
		displayName: "Acel",
		role: "user" as const,
		password: "e2e-accounts-pass",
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
