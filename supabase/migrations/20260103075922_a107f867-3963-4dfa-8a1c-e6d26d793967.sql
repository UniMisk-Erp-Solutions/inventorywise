-- Create a security definer function to check if user is platform master admin
CREATE OR REPLACE FUNCTION public.is_platform_master_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = 'platform_master_admin'
  )
$$;

-- Create RLS policies for master admin to view all organizations
CREATE POLICY "Master admin can view all organizations"
ON public.organizations
FOR SELECT
TO authenticated
USING (public.is_platform_master_admin(auth.uid()));

-- Create RLS policies for master admin to view all profiles
CREATE POLICY "Master admin can view all profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (public.is_platform_master_admin(auth.uid()));

-- Create RLS policies for master admin to view all org_members
CREATE POLICY "Master admin can view all org members"
ON public.org_members
FOR SELECT
TO authenticated
USING (public.is_platform_master_admin(auth.uid()));

-- Create RLS policies for master admin to manage organizations
CREATE POLICY "Master admin can manage all organizations"
ON public.organizations
FOR ALL
TO authenticated
USING (public.is_platform_master_admin(auth.uid()))
WITH CHECK (public.is_platform_master_admin(auth.uid()));

-- Create RLS policies for master admin to manage org_members
CREATE POLICY "Master admin can manage all org members"
ON public.org_members
FOR ALL
TO authenticated
USING (public.is_platform_master_admin(auth.uid()))
WITH CHECK (public.is_platform_master_admin(auth.uid()));