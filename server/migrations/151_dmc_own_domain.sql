-- O7 (S1-048): the DMC own-domain right.
--
-- The own domain is used only when three independent things agree: the CURRENT contract version gives
-- the right (dmc_contracts.own_domain_right), the operator switched it on (own_domain_enabled), and the
-- DMC proved control of the hostname through a _bed4book.<domain> TXT record (own_domain_verified_at).
-- Without all three the app hands out the standard <slug>.bed4book.com address.
--
-- The right travels with the contract version (079), so a new version without it switches the own
-- domain off on the next read without rewriting the switch. DNS/TLS/vhost provisioning stays outside
-- the repo (ruling 5); this migration stores only the data the app owns.

ALTER TABLE dmc_contracts ADD COLUMN IF NOT EXISTS own_domain_right boolean NOT NULL DEFAULT false;

ALTER TABLE dmc_onboarding ADD COLUMN IF NOT EXISTS own_domain_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE dmc_onboarding ADD COLUMN IF NOT EXISTS own_domain text;
ALTER TABLE dmc_onboarding ADD COLUMN IF NOT EXISTS own_domain_token text;
ALTER TABLE dmc_onboarding ADD COLUMN IF NOT EXISTS own_domain_verified_at timestamptz;

-- One hostname belongs to one DMC, compared case-insensitively. NULL rows are not constrained
-- (multiple DMCs may have no own domain). The PUT lower-cases the value too; the index is the guard.
CREATE UNIQUE INDEX IF NOT EXISTS dmc_onboarding_own_domain_key ON dmc_onboarding ((lower(own_domain)));

-- A verification timestamp without a stored hostname would describe nothing.
ALTER TABLE dmc_onboarding DROP CONSTRAINT IF EXISTS dmc_onboarding_own_domain_verified_check;
ALTER TABLE dmc_onboarding ADD CONSTRAINT dmc_onboarding_own_domain_verified_check CHECK (
  own_domain_verified_at IS NULL OR own_domain IS NOT NULL
);

-- A token only exists next to the hostname it proves.
ALTER TABLE dmc_onboarding DROP CONSTRAINT IF EXISTS dmc_onboarding_own_domain_token_check;
ALTER TABLE dmc_onboarding ADD CONSTRAINT dmc_onboarding_own_domain_token_check CHECK (
  own_domain_token IS NULL OR own_domain IS NOT NULL
);
