-- Stock can also be given to a person for good. It is not expected back, so the request is closed at once.
ALTER TABLE public.inventory_requests
  DROP CONSTRAINT inventory_requests_issue_type_check,
  ADD CONSTRAINT inventory_requests_issue_type_check CHECK (issue_type IN ('OUTSIDE', 'OFFICE', 'PERMANENT'));
