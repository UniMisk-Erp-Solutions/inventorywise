-- Add RLS policies for master admin to view all products and locations for stats
CREATE POLICY "Master admin can view all products"
ON public.products
FOR SELECT
TO authenticated
USING (public.is_platform_master_admin(auth.uid()));

CREATE POLICY "Master admin can view all locations"
ON public.locations
FOR SELECT
TO authenticated
USING (public.is_platform_master_admin(auth.uid()));

-- Allow master admin to manage all user_roles
CREATE POLICY "Master admin can manage all user roles"
ON public.user_roles
FOR ALL
TO authenticated
USING (public.is_platform_master_admin(auth.uid()))
WITH CHECK (public.is_platform_master_admin(auth.uid()));