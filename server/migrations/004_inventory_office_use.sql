-- Stock is issued either to leave the office, or for use inside it at a named place.
-- Requests recorded before this distinction count as having left.
ALTER TABLE public.inventory_requests
  ADD COLUMN issue_type TEXT NOT NULL DEFAULT 'OUTSIDE' CHECK (issue_type IN ('OUTSIDE', 'OFFICE')),
  ADD CONSTRAINT inventory_requests_office_location
    CHECK (issue_type <> 'OFFICE' OR length(trim(COALESCE(location, ''))) > 0);
