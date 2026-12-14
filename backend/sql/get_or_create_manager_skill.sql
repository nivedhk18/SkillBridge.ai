BEGIN;

-- Retain the original spelling and ID. Fail atomically if existing names collide.
CREATE UNIQUE INDEX skills_normalized_name_uidx
    ON public.skills (lower(btrim(skill_name)));

GRANT INSERT (skill_name) ON public.skills TO authenticated;

CREATE POLICY "Active managers can create catalog skills"
    ON public.skills FOR INSERT TO authenticated
    WITH CHECK (public.is_active_manager());

CREATE FUNCTION public.get_or_create_manager_skill(p_skill_name text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
DECLARE
    v_name text := btrim(p_skill_name);
    v_result jsonb;
BEGIN
    IF public.is_active_manager() IS NOT TRUE THEN
        RAISE EXCEPTION 'Active manager access required' USING ERRCODE = '42501';
    END IF;

    IF v_name IS NULL OR char_length(v_name) NOT BETWEEN 1 AND 100
       OR v_name !~ '[^[:space:]]' THEN
        RAISE EXCEPTION 'Skill name must contain 1 to 100 characters'
            USING ERRCODE = '22023';
    END IF;

    LOOP
        SELECT jsonb_build_object('skill_id', skill_id, 'skill_name', skill_name)
        INTO v_result
        FROM public.skills
        WHERE lower(btrim(skill_name)) = lower(v_name);

        IF FOUND THEN
            RETURN v_result;
        END IF;

        INSERT INTO public.skills (skill_name) VALUES (v_name)
        ON CONFLICT DO NOTHING
        RETURNING jsonb_build_object('skill_id', skill_id, 'skill_name', skill_name)
        INTO v_result;

        IF FOUND THEN
            RETURN v_result;
        END IF;
        -- A concurrent insert won. The next SELECT sees its committed row
        -- under READ COMMITTED, without requiring UPDATE privileges.
    END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_manager_skill(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_or_create_manager_skill(text) TO authenticated;

COMMIT;
