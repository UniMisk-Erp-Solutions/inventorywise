-- Allow authenticated users to create an organization and become its first admin safely
-- Uses a SECURITY DEFINER function to avoid needing overly-permissive RLS on org_members.

CREATE OR REPLACE FUNCTION public.create_organization_with_admin(
  _name text,
  _mode public.org_mode,
  _user_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_org_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF _user_id IS NULL OR _user_id <> auth.uid() THEN
    RAISE EXCEPTION 'Invalid user';
  END IF;

  IF _name IS NULL OR length(trim(_name)) = 0 THEN
    RAISE EXCEPTION 'Organization name is required';
  END IF;

  INSERT INTO public.organizations (name, mode)
  VALUES (trim(_name), COALESCE(_mode, 'HOUSEHOLD'::public.org_mode))
  RETURNING id INTO new_org_id;

  INSERT INTO public.org_members (org_id, user_id, role, status)
  VALUES (new_org_id, _user_id, 'org_admin'::public.app_role, 'active');

  RETURN new_org_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_organization_with_admin(text, public.org_mode, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_organization_with_admin(text, public.org_mode, uuid) TO authenticated;
