-- Manager-controlled Employee Skill Management migration for SkillBridge.ai.
-- Adds verification metadata + consistency constraint + server-side verification
-- trigger to public.employee_skills, removes the three employee self-service
-- write policies, and adds manager-scoped INSERT/UPDATE/DELETE RLS policies.
--
-- Preserves:
--   - public.skills table, grants, and policies
--   - existing constraints, unique constraints, indexes, and foreign keys on public.employee_skills
--   - existing SELECT RLS policies for employees and managers

BEGIN;

-- 1. Add verification metadata columns and consistency CHECK constraint
ALTER TABLE public.employee_skills
    ADD COLUMN IF NOT EXISTS is_verified boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS verified_by uuid NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS verified_at timestamptz NULL;

ALTER TABLE public.employee_skills
    DROP CONSTRAINT IF EXISTS employee_skills_verification_consistency_check,
    ADD CONSTRAINT employee_skills_verification_consistency_check CHECK (
        (is_verified = false AND verified_by IS NULL AND verified_at IS NULL)
        OR
        (is_verified = true AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
    );

-- 2. Enforce verification metadata server-side (never trust client-supplied values)
CREATE OR REPLACE FUNCTION public.enforce_employee_skill_verification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_caller_id uuid := auth.uid();
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF COALESCE(NEW.is_verified, false) THEN
            IF v_caller_id IS NULL THEN
                RAISE EXCEPTION 'Authenticated manager context required to verify skill'
                    USING ERRCODE = '42501';
            END IF;
            NEW.is_verified := true;
            NEW.verified_by := v_caller_id;
            NEW.verified_at := now();
        ELSE
            NEW.is_verified := false;
            NEW.verified_by := NULL;
            NEW.verified_at := NULL;
        END IF;
        RETURN NEW;
    END IF;

    -- TG_OP = 'UPDATE'
    IF NOT COALESCE(NEW.is_verified, false) THEN
        NEW.is_verified := false;
        NEW.verified_by := NULL;
        NEW.verified_at := NULL;
    ELSIF NOT COALESCE(OLD.is_verified, false) THEN
        -- Transitioning from unverified -> verified: stamp current verifier & timestamp
        IF v_caller_id IS NULL THEN
            RAISE EXCEPTION 'Authenticated manager context required to verify skill'
                USING ERRCODE = '42501';
        END IF;
        NEW.is_verified := true;
        NEW.verified_by := v_caller_id;
        NEW.verified_at := now();
    ELSE
        -- Already verified: preserve original verifier and timestamp on unrelated edits
        NEW.is_verified := true;
        NEW.verified_by := COALESCE(OLD.verified_by, v_caller_id);
        NEW.verified_at := COALESCE(OLD.verified_at, now());
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_employee_skill_verification ON public.employee_skills;

CREATE TRIGGER trg_enforce_employee_skill_verification
BEFORE INSERT OR UPDATE ON public.employee_skills
FOR EACH ROW
EXECUTE FUNCTION public.enforce_employee_skill_verification();

-- 3. Remove only the three employee self-service write policies (preserve all SELECT policies)
DROP POLICY IF EXISTS "Employees can add their own skills" ON public.employee_skills;
DROP POLICY IF EXISTS "Employees can update their own skills" ON public.employee_skills;
DROP POLICY IF EXISTS "Employees can delete their own skills" ON public.employee_skills;

-- 4. Grant required write privileges on public.employee_skills to authenticated
--    (existing SELECT privileges on employee_skills and skills are preserved)
GRANT INSERT, UPDATE, DELETE ON public.employee_skills TO authenticated;

-- 5. Manager-scoped INSERT, UPDATE, and DELETE RLS policies
CREATE POLICY "Managers can insert team employee skills"
ON public.employee_skills
FOR INSERT
TO authenticated
WITH CHECK (
    public.is_active_manager()
    AND public.is_team_employee(employee_id)
);

CREATE POLICY "Managers can update team employee skills"
ON public.employee_skills
FOR UPDATE
TO authenticated
USING (
    public.is_active_manager()
    AND public.is_team_employee(employee_id)
)
WITH CHECK (
    public.is_active_manager()
    AND public.is_team_employee(employee_id)
);

CREATE POLICY "Managers can delete team employee skills"
ON public.employee_skills
FOR DELETE
TO authenticated
USING (
    public.is_active_manager()
    AND public.is_team_employee(employee_id)
);

COMMIT;
