-- Add join_code column to organizations for users to join via code
ALTER TABLE public.organizations 
ADD COLUMN IF NOT EXISTS join_code TEXT UNIQUE DEFAULT encode(gen_random_bytes(4), 'hex');

-- Add primary_color and secondary_color for org customization
ALTER TABLE public.organizations
ADD COLUMN IF NOT EXISTS primary_color TEXT DEFAULT '#3B82F6',
ADD COLUMN IF NOT EXISTS secondary_color TEXT DEFAULT '#10B981';

-- Create index for join code lookups
CREATE INDEX IF NOT EXISTS idx_organizations_join_code ON public.organizations(join_code);

-- Create function to regenerate join code
CREATE OR REPLACE FUNCTION public.regenerate_join_code(org_id uuid)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_code TEXT;
BEGIN
  new_code := encode(gen_random_bytes(4), 'hex');
  UPDATE public.organizations SET join_code = new_code WHERE id = org_id;
  RETURN new_code;
END;
$$;

-- Create function to join organization by code
CREATE OR REPLACE FUNCTION public.join_org_by_code(_user_id uuid, _join_code text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  org_id uuid;
BEGIN
  -- Find the organization by join code
  SELECT id INTO org_id FROM public.organizations WHERE join_code = _join_code;
  
  IF org_id IS NULL THEN
    RAISE EXCEPTION 'Invalid join code';
  END IF;
  
  -- Check if user is already a member
  IF EXISTS (SELECT 1 FROM public.org_members WHERE user_id = _user_id AND org_id = org_id) THEN
    RAISE EXCEPTION 'Already a member of this organization';
  END IF;
  
  -- Add user as staff member
  INSERT INTO public.org_members (org_id, user_id, role, status)
  VALUES (org_id, _user_id, 'staff', 'active');
  
  RETURN org_id;
END;
$$;