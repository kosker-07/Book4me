-- Migration 195 — CRM approvals (S1-189): a refund, a compensation or a loss-making resolution waits for approval.
-- book='operator' rows belong to the platform owner (book_id NULL); book='dmc' rows belong to that DMC.
CREATE TABLE IF NOT EXISTS crm_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book text NOT NULL CHECK (book IN ('operator', 'dmc')),
  book_id uuid REFERENCES agencies(id) ON DELETE CASCADE,
  account_agency_id uuid REFERENCES agencies(id) ON DELETE SET NULL,
  action text NOT NULL,
  amount numeric(14,2),
  currency text CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  note text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  requested_by uuid REFERENCES users(id) ON DELETE SET NULL,
  decided_by uuid REFERENCES users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_approvals_book_id CHECK ((book = 'operator') = (book_id IS NULL)),
  CONSTRAINT crm_approvals_decided CHECK ((status = 'pending') = (decided_at IS NULL))
);

CREATE INDEX IF NOT EXISTS crm_approvals_pending ON crm_approvals(book, book_id, status, created_at)
  WHERE status = 'pending';
