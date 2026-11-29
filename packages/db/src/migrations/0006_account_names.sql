-- Preflight (PR #63 review): stop before any change if existing names would violate the new
-- index or check. Nothing is renamed or deleted here; the error lists account IDs only, and
-- the reviewed remediation is in docs/sprints/sprint-2/f03-account-management.md.
DO $$
DECLARE
	duplicates text;
	invalid text;
BEGIN
	SELECT string_agg(format('owner %s: %s', owner_id, ids), '; ' ORDER BY owner_id, ids)
	INTO duplicates
	FROM (
		SELECT owner_id, string_agg(id::text, ', ' ORDER BY created_at, id) AS ids
		FROM accounts
		GROUP BY owner_id, lower(name)
		HAVING count(*) > 1
	) conflicts;
	SELECT string_agg(id::text, ', ' ORDER BY id)
	INTO invalid
	FROM accounts
	WHERE NOT (char_length(name) BETWEEN 1 AND 80 AND name = btrim(name));
	IF duplicates IS NOT NULL OR invalid IS NOT NULL THEN
		RAISE EXCEPTION USING
			ERRCODE = 'check_violation',
			MESSAGE = format(
				'PocketLedger migration 0006_account_names stopped before changing anything. Accounts of one owner whose names are equal ignoring letter case: %s. Accounts whose name is not 1 to 80 characters without leading or trailing spaces: %s. Rename these accounts with the reviewed remediation in docs/sprints/sprint-2/f03-account-management.md, then rerun the migration.',
				coalesce(duplicates, 'none'),
				coalesce(invalid, 'none')
			);
	END IF;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_owner_name_lower_unique" ON "accounts" USING btree ("owner_id",lower("name"));--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_name_valid" CHECK (char_length("accounts"."name") BETWEEN 1 AND 80 AND "accounts"."name" = btrim("accounts"."name"));
