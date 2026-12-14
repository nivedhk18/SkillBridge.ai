-- Atomic manager task allocation RPC for SkillBridge.ai.
-- Runs strictly under caller permissions (SECURITY INVOKER) and preserves
-- all existing RLS policies, grants, and partial unique index uq_active_task_employee.
--
-- Do NOT modify existing RLS policies, tables, or indexes in this migration.

CREATE OR REPLACE FUNCTION public.create_task_allocation(
    p_task_id uuid,
    p_employee_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_caller_id uuid := auth.uid();
    v_task_status text;
    v_task_owner uuid;
    v_employee_user_id uuid;
    v_employee_manager_id uuid;
    v_availability_status text;
    v_account_status text;
    v_next_task_status text;
    v_task_status_updated boolean := false;
    v_allocation public.allocations%ROWTYPE;
BEGIN
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'SB401';
    END IF;

    -- Lock the task row inside this transaction so status checks and transitions are atomic.
    -- Existing tasks SELECT/UPDATE RLS checks is_active_manager() AND created_by = auth.uid().
    SELECT task_status, created_by
    INTO v_task_status, v_task_owner
    FROM public.tasks
    WHERE task_id = p_task_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Task not found' USING ERRCODE = 'SB404';
    END IF;

    IF v_task_owner IS DISTINCT FROM v_caller_id THEN
        RAISE EXCEPTION 'Manager does not own this task' USING ERRCODE = 'SB403';
    END IF;

    IF lower(trim(coalesce(v_task_status, ''))) IN ('completed', 'cancelled') THEN
        RAISE EXCEPTION 'Task cannot be allocated in its current status' USING ERRCODE = 'SB410';
    END IF;

    -- Re-validate employee team membership, availability, and active account status
    -- inside the same database transaction.
    SELECT user_id, manager_id, availability_status
    INTO v_employee_user_id, v_employee_manager_id, v_availability_status
    FROM public.employees
    WHERE employee_id = p_employee_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Employee not found' USING ERRCODE = 'SB414';
    END IF;

    IF v_employee_manager_id IS DISTINCT FROM v_caller_id THEN
        RAISE EXCEPTION 'Employee is outside manager team' USING ERRCODE = 'SB413';
    END IF;

    IF lower(trim(coalesce(v_availability_status, ''))) = 'unavailable' THEN
        RAISE EXCEPTION 'Unavailable employee cannot be allocated' USING ERRCODE = 'SB416';
    END IF;

    SELECT account_status
    INTO v_account_status
    FROM public.users
    WHERE user_id = v_employee_user_id;

    IF NOT FOUND OR lower(trim(coalesce(v_account_status, ''))) <> 'active' THEN
        RAISE EXCEPTION 'Inactive employee cannot be allocated' USING ERRCODE = 'SB415';
    END IF;

    -- Existing allocations INSERT RLS policy enforces:
    -- is_active_manager(), assigned_by = auth.uid(),
    -- is_team_employee(employee_id), and is_manager_task(task_id).
    -- Existing partial unique index uq_active_task_employee enforces uniqueness (SQLSTATE 23505).
    INSERT INTO public.allocations (
        task_id,
        employee_id,
        assigned_by,
        allocation_status
    )
    VALUES (
        p_task_id,
        p_employee_id,
        v_caller_id,
        'active'
    )
    RETURNING *
    INTO v_allocation;

    IF lower(trim(coalesce(v_task_status, ''))) = 'pending' THEN
        UPDATE public.tasks
        SET task_status = 'assigned',
            updated_at = now()
        WHERE task_id = p_task_id
          AND created_by = v_caller_id
          AND task_status = 'pending'
        RETURNING task_status
        INTO v_next_task_status;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Pending task status update affected zero rows'
                USING ERRCODE = 'SB500';
        END IF;

        v_task_status_updated := true;
    ELSE
        v_next_task_status := v_task_status;
    END IF;

    RETURN jsonb_build_object(
        'allocation', jsonb_build_object(
            'allocation_id', v_allocation.allocation_id,
            'task_id', v_allocation.task_id,
            'employee_id', v_allocation.employee_id,
            'assigned_by', v_allocation.assigned_by,
            'assigned_at', v_allocation.assigned_at,
            'allocation_status', v_allocation.allocation_status
        ),
        'task_status', v_next_task_status,
        'task_status_updated', v_task_status_updated
    );
END;
$$;

REVOKE ALL ON FUNCTION public.create_task_allocation(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_task_allocation(uuid, uuid) TO authenticated;
