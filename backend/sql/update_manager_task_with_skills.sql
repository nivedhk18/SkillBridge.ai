-- Atomically update a manager-owned task and synchronize its required skills.
-- Runs as the authenticated caller so the existing RLS policies remain enforced.

BEGIN;

CREATE OR REPLACE FUNCTION public.update_manager_task_with_skills(
    p_task_id uuid,
    p_updates jsonb,
    p_required_skills jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_caller_id uuid := auth.uid();
    v_task public.tasks%ROWTYPE;
    v_task_patch public.tasks%ROWTYPE;
BEGIN
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
    END IF;

    IF public.is_active_manager() IS NOT TRUE THEN
        RAISE EXCEPTION 'Active manager access required' USING ERRCODE = '42501';
    END IF;

    IF p_updates IS NULL OR jsonb_typeof(p_updates) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Task updates must be a JSON object' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_object_keys(p_updates) AS update_keys(key)
        WHERE update_keys.key <> ALL (ARRAY[
            'task_title',
            'description',
            'priority',
            'difficulty',
            'estimated_hours',
            'deadline',
            'task_status'
        ]::text[])
    ) THEN
        RAISE EXCEPTION 'Unsupported task update field' USING ERRCODE = '22023';
    END IF;

    IF p_required_skills IS NOT NULL THEN
        IF jsonb_typeof(p_required_skills) IS DISTINCT FROM 'array' THEN
            RAISE EXCEPTION 'Required skills must be a JSON array' USING ERRCODE = '22023';
        END IF;

        IF EXISTS (
            SELECT requested.skill_id
            FROM jsonb_to_recordset(p_required_skills) AS requested(
                skill_id uuid,
                minimum_proficiency text,
                importance text
            )
            GROUP BY requested.skill_id
            HAVING count(*) > 1
        ) THEN
            RAISE EXCEPTION 'Required skills contain duplicate skill IDs'
                USING ERRCODE = '22023';
        END IF;
    END IF;

    SELECT *
    INTO v_task
    FROM public.tasks
    WHERE task_id = p_task_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Task not found' USING ERRCODE = 'P0002';
    END IF;

    IF v_task.created_by IS DISTINCT FROM v_caller_id
       OR public.is_manager_task(p_task_id) IS NOT TRUE THEN
        RAISE EXCEPTION 'Manager does not own this task' USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO v_task_patch
    FROM jsonb_populate_record(NULL::public.tasks, p_updates);

    UPDATE public.tasks AS task
    SET task_title = CASE WHEN p_updates ? 'task_title' THEN v_task_patch.task_title ELSE task.task_title END,
        description = CASE WHEN p_updates ? 'description' THEN v_task_patch.description ELSE task.description END,
        priority = CASE WHEN p_updates ? 'priority' THEN v_task_patch.priority ELSE task.priority END,
        difficulty = CASE WHEN p_updates ? 'difficulty' THEN v_task_patch.difficulty ELSE task.difficulty END,
        estimated_hours = CASE WHEN p_updates ? 'estimated_hours' THEN v_task_patch.estimated_hours ELSE task.estimated_hours END,
        deadline = CASE WHEN p_updates ? 'deadline' THEN v_task_patch.deadline ELSE task.deadline END,
        task_status = CASE WHEN p_updates ? 'task_status' THEN v_task_patch.task_status ELSE task.task_status END,
        updated_at = now()
    WHERE task.task_id = p_task_id
      AND task.created_by = v_caller_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Task update affected zero rows' USING ERRCODE = 'P0002';
    END IF;

    IF p_required_skills IS NOT NULL THEN
        DELETE FROM public.task_required_skills AS existing
        WHERE existing.task_id = p_task_id
          AND NOT EXISTS (
              SELECT 1
              FROM jsonb_to_recordset(p_required_skills) AS requested(
                  skill_id uuid,
                  minimum_proficiency text,
                  importance text
              )
              WHERE requested.skill_id = existing.skill_id
          );

        INSERT INTO public.task_required_skills (
            task_id,
            skill_id,
            minimum_proficiency,
            importance
        )
        SELECT
            p_task_id,
            requested.skill_id,
            requested.minimum_proficiency,
            COALESCE(requested.importance, 'important')
        FROM jsonb_to_recordset(p_required_skills) AS requested(
            skill_id uuid,
            minimum_proficiency text,
            importance text
        )
        ON CONFLICT (task_id, skill_id)
        DO UPDATE SET
            minimum_proficiency = EXCLUDED.minimum_proficiency,
            importance = COALESCE(EXCLUDED.importance, 'important');
    END IF;

    RETURN jsonb_build_object('task_id', p_task_id);
END;
$$;

REVOKE ALL ON FUNCTION public.update_manager_task_with_skills(uuid, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_manager_task_with_skills(uuid, jsonb, jsonb) TO authenticated;

COMMIT;
