-- Employee Skill Request & Manager Approval workflow migration for SkillBridge.ai.
-- Creates public.skill_requests, partial unique indexes preventing duplicate
-- pending requests, employee/manager RLS policies, and the atomic SECURITY INVOKER
-- approval RPC public.approve_employee_skill_request(uuid, uuid).
--
-- Preserves:
--   - public.employee_skills verification trigger (trg_enforce_employee_skill_verification)
--   - existing employee_skills and skills constraints & SELECT policies

BEGIN;

-- 1. Create public.skill_requests table
CREATE TABLE IF NOT EXISTS public.skill_requests (
    request_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id uuid NOT NULL REFERENCES public.employees(employee_id) ON DELETE CASCADE,
    skill_id uuid NULL REFERENCES public.skills(skill_id) ON DELETE SET NULL,
    requested_skill_name character varying NOT NULL,
    proficiency_level character varying NOT NULL,
    years_of_experience numeric NOT NULL DEFAULT 0,
    status character varying NOT NULL DEFAULT 'pending',
    reviewed_by uuid NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
    reviewed_at timestamp with time zone NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT skill_requests_name_not_empty CHECK (length(btrim(requested_skill_name)) > 0),
    CONSTRAINT skill_requests_proficiency_check CHECK (
        proficiency_level IN ('beginner', 'intermediate', 'advanced', 'expert')
    ),
    CONSTRAINT skill_requests_years_check CHECK (years_of_experience >= 0),
    CONSTRAINT skill_requests_status_check CHECK (
        status IN ('pending', 'approved', 'rejected')
    ),
    CONSTRAINT skill_requests_review_consistency_check CHECK (
        (status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL)
        OR
        (status IN ('approved', 'rejected') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
    )
);

-- 2. Partial unique indexes preventing duplicate pending requests
CREATE UNIQUE INDEX IF NOT EXISTS uq_pending_skill_request_skill_id
    ON public.skill_requests (employee_id, skill_id)
    WHERE status = 'pending' AND skill_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_pending_skill_request_name
    ON public.skill_requests (employee_id, lower(btrim(requested_skill_name)))
    WHERE status = 'pending';

-- 3. Enable RLS and grant privileges on public.skill_requests
ALTER TABLE public.skill_requests ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.skill_requests TO authenticated;

DROP POLICY IF EXISTS "Employees can read their own skill requests" ON public.skill_requests;
CREATE POLICY "Employees can read their own skill requests"
ON public.skill_requests
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.employees e
        WHERE e.employee_id = skill_requests.employee_id
          AND e.user_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "Employees can submit their own skill requests" ON public.skill_requests;
CREATE POLICY "Employees can submit their own skill requests"
ON public.skill_requests
FOR INSERT
TO authenticated
WITH CHECK (
    status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND EXISTS (
        SELECT 1
        FROM public.employees e
        WHERE e.employee_id = skill_requests.employee_id
          AND e.user_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "Managers can read team skill requests" ON public.skill_requests;
CREATE POLICY "Managers can read team skill requests"
ON public.skill_requests
FOR SELECT
TO authenticated
USING (
    public.is_active_manager()
    AND public.is_team_employee(employee_id)
);

DROP POLICY IF EXISTS "Managers can review team skill requests" ON public.skill_requests;
CREATE POLICY "Managers can review team skill requests"
ON public.skill_requests
FOR UPDATE
TO authenticated
USING (
    public.is_active_manager()
    AND public.is_team_employee(employee_id)
)
WITH CHECK (
    public.is_active_manager()
    AND public.is_team_employee(employee_id)
    AND status IN ('approved', 'rejected')
    AND reviewed_by = auth.uid()
    AND reviewed_at IS NOT NULL
);

-- Ensure active managers can insert new catalog skills when approving custom skill requests
GRANT INSERT ON public.skills TO authenticated;
DROP POLICY IF EXISTS "Managers can insert catalog skills" ON public.skills;
CREATE POLICY "Managers can insert catalog skills"
ON public.skills
FOR INSERT
TO authenticated
WITH CHECK (public.is_active_manager());

-- 4. Atomic SECURITY INVOKER RPC for manager approval of an employee skill request
CREATE OR REPLACE FUNCTION public.approve_employee_skill_request(
    p_request_id uuid,
    p_employee_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_caller_id uuid := auth.uid();
    v_req public.skill_requests%ROWTYPE;
    v_skill_id uuid;
    v_skill_row public.skills%ROWTYPE;
    v_emp_skill public.employee_skills%ROWTYPE;
    v_updated_req public.skill_requests%ROWTYPE;
BEGIN
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'SB401';
    END IF;

    IF NOT public.is_active_manager() THEN
        RAISE EXCEPTION 'Active manager authorization required' USING ERRCODE = 'SB403';
    END IF;

    IF NOT public.is_team_employee(p_employee_id) THEN
        RAISE EXCEPTION 'Employee does not belong to your team' USING ERRCODE = 'SB404';
    END IF;

    SELECT *
    INTO v_req
    FROM public.skill_requests
    WHERE request_id = p_request_id
      AND employee_id = p_employee_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Skill request not found' USING ERRCODE = 'SB414';
    END IF;

    IF v_req.status <> 'pending' THEN
        RAISE EXCEPTION 'Skill request has already been reviewed' USING ERRCODE = 'SB410';
    END IF;

    -- Resolve existing catalog skill or create new master skill
    IF v_req.skill_id IS NOT NULL THEN
        SELECT * INTO v_skill_row
        FROM public.skills
        WHERE skill_id = v_req.skill_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Referenced catalog skill not found' USING ERRCODE = 'SB414';
        END IF;
        v_skill_id := v_skill_row.skill_id;
    ELSE
        SELECT * INTO v_skill_row
        FROM public.skills
        WHERE lower(btrim(skill_name)) = lower(btrim(v_req.requested_skill_name))
        LIMIT 1;

        IF NOT FOUND THEN
            INSERT INTO public.skills (skill_name)
            VALUES (btrim(v_req.requested_skill_name))
            RETURNING * INTO v_skill_row;
        END IF;
        v_skill_id := v_skill_row.skill_id;
    END IF;

    -- Upsert/verify employee_skills safely without creating duplicates
    SELECT * INTO v_emp_skill
    FROM public.employee_skills
    WHERE employee_id = p_employee_id
      AND skill_id = v_skill_id
    FOR UPDATE;

    IF NOT FOUND THEN
        INSERT INTO public.employee_skills (
            employee_id,
            skill_id,
            proficiency_level,
            years_of_experience,
            is_verified
        )
        VALUES (
            p_employee_id,
            v_skill_id,
            v_req.proficiency_level,
            v_req.years_of_experience,
            true
        )
        RETURNING * INTO v_emp_skill;
    ELSIF COALESCE(v_emp_skill.is_verified, false) = false THEN
        UPDATE public.employee_skills
        SET proficiency_level = v_req.proficiency_level,
            years_of_experience = GREATEST(COALESCE(v_emp_skill.years_of_experience, 0), v_req.years_of_experience),
            is_verified = true
        WHERE employee_skill_id = v_emp_skill.employee_skill_id
        RETURNING * INTO v_emp_skill;
    END IF;
    -- If already verified, preserve existing verified employee_skills row without duplicating

    UPDATE public.skill_requests
    SET status = 'approved',
        skill_id = v_skill_id,
        reviewed_by = v_caller_id,
        reviewed_at = now(),
        updated_at = now()
    WHERE request_id = p_request_id
    RETURNING * INTO v_updated_req;

    RETURN jsonb_build_object(
        'request', jsonb_build_object(
            'request_id', v_updated_req.request_id,
            'employee_id', v_updated_req.employee_id,
            'skill_id', v_updated_req.skill_id,
            'requested_skill_name', v_updated_req.requested_skill_name,
            'proficiency_level', v_updated_req.proficiency_level,
            'years_of_experience', v_updated_req.years_of_experience,
            'status', v_updated_req.status,
            'reviewed_by', v_updated_req.reviewed_by,
            'reviewed_at', v_updated_req.reviewed_at,
            'created_at', v_updated_req.created_at,
            'updated_at', v_updated_req.updated_at
        ),
        'skill', jsonb_build_object(
            'employee_skill_id', v_emp_skill.employee_skill_id,
            'employee_id', v_emp_skill.employee_id,
            'skill_id', v_emp_skill.skill_id,
            'skill_name', v_skill_row.skill_name,
            'category', v_skill_row.category,
            'description', v_skill_row.description,
            'proficiency_level', v_emp_skill.proficiency_level,
            'years_of_experience', v_emp_skill.years_of_experience,
            'is_verified', v_emp_skill.is_verified,
            'verified_by', v_emp_skill.verified_by,
            'verified_at', v_emp_skill.verified_at,
            'created_at', v_emp_skill.created_at
        )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.approve_employee_skill_request(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.approve_employee_skill_request(uuid, uuid) TO authenticated;

COMMIT;
