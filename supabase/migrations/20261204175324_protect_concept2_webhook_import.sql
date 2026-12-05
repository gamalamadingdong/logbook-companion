ALTER TABLE public.user_integrations
  ADD COLUMN concept2_connection_revision uuid NOT NULL DEFAULT gen_random_uuid();

-- The browser can clear a binding on relink. Only the server can establish one.
CREATE FUNCTION public.guard_concept2_webhook_binding()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.concept2_user_id IS NOT NULL AND current_user <> 'service_role' THEN
    IF TG_OP = 'INSERT' THEN
      RAISE EXCEPTION 'Concept2 account binding is server-managed' USING ERRCODE = '42501';
    ELSIF NEW.concept2_user_id IS DISTINCT FROM OLD.concept2_user_id THEN
      RAISE EXCEPTION 'Concept2 account binding is server-managed' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.concept2_connection_revision := gen_random_uuid();
  ELSIF ROW(NEW.concept2_token, NEW.concept2_refresh_token, NEW.concept2_expires_at)
      IS DISTINCT FROM ROW(OLD.concept2_token, OLD.concept2_refresh_token, OLD.concept2_expires_at) THEN
    NEW.concept2_connection_revision := gen_random_uuid();
  ELSE
    NEW.concept2_connection_revision := OLD.concept2_connection_revision;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER guard_concept2_webhook_binding
  BEFORE INSERT OR UPDATE ON public.user_integrations
  FOR EACH ROW EXECUTE FUNCTION public.guard_concept2_webhook_binding();

-- The existing workout external ID key is global, so a Concept2 account has
-- one webhook destination. An athlete can free the binding by reconnecting.
CREATE UNIQUE INDEX user_integrations_concept2_webhook_account_key
  ON public.user_integrations (concept2_user_id) WHERE concept2_user_id IS NOT NULL;

CREATE FUNCTION public.apply_concept2_webhook_workout(
  p_user_id uuid,
  p_account_id text,
  p_connection_revision uuid,
  p_external_id text,
  p_expected_id uuid,
  p_expected_updated_at timestamptz,
  p_workout jsonb,
  p_buckets jsonb
)
RETURNS TABLE (id uuid, updated_at timestamptz)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  incoming public.workout_logs;
  saved_id uuid;
  saved_at timestamptz;
BEGIN
  -- Keep this OAuth binding stable through the workout write.
  PERFORM 1 FROM public.user_integrations AS connection
  WHERE connection.user_id = p_user_id
    AND connection.concept2_user_id = p_account_id
    AND connection.concept2_connection_revision = p_connection_revision
    AND connection.concept2_token IS NOT NULL
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Concept2 connection changed during import';
  END IF;

  incoming := jsonb_populate_record(NULL::public.workout_logs, p_workout);
  IF p_expected_id IS NULL THEN
    INSERT INTO public.workout_logs AS workout (
      user_id, external_id, source, workout_name, workout_type, completed_at,
      distance_meters, rest_distance_meters, duration_minutes, duration_seconds,
      watts, average_stroke_rate, calories_burned, average_heart_rate, max_heart_rate,
      notes, raw_data, zone_distribution, canonical_name, canonical_signature, avg_split_500m
    ) VALUES (
      p_user_id, p_external_id, 'concept2', incoming.workout_name, incoming.workout_type, incoming.completed_at,
      incoming.distance_meters, incoming.rest_distance_meters, incoming.duration_minutes, incoming.duration_seconds,
      incoming.watts, incoming.average_stroke_rate, incoming.calories_burned, incoming.average_heart_rate, incoming.max_heart_rate,
      incoming.notes, incoming.raw_data, incoming.zone_distribution, incoming.canonical_name, incoming.canonical_signature,
      incoming.avg_split_500m
    )
    ON CONFLICT (external_id) DO NOTHING
    RETURNING workout.id, workout.updated_at INTO saved_id, saved_at;
  ELSE
    UPDATE public.workout_logs AS workout SET
      workout_name = incoming.workout_name,
      workout_type = incoming.workout_type,
      completed_at = incoming.completed_at,
      distance_meters = incoming.distance_meters,
      rest_distance_meters = incoming.rest_distance_meters,
      duration_minutes = incoming.duration_minutes,
      duration_seconds = incoming.duration_seconds,
      watts = incoming.watts,
      average_stroke_rate = incoming.average_stroke_rate,
      calories_burned = incoming.calories_burned,
      average_heart_rate = incoming.average_heart_rate,
      max_heart_rate = incoming.max_heart_rate,
      raw_data = incoming.raw_data,
      zone_distribution = incoming.zone_distribution,
      canonical_name = CASE WHEN nullif(btrim(workout.manual_rwn), '') IS NULL
        THEN incoming.canonical_name ELSE workout.canonical_name END,
      canonical_signature = CASE WHEN nullif(btrim(workout.manual_rwn), '') IS NULL
        THEN incoming.canonical_signature ELSE workout.canonical_signature END,
      avg_split_500m = incoming.avg_split_500m
    WHERE workout.id = p_expected_id
      AND workout.user_id = p_user_id
      AND workout.external_id = p_external_id
      AND workout.source = 'concept2'
      AND workout.updated_at IS NOT DISTINCT FROM p_expected_updated_at
    RETURNING workout.id, workout.updated_at INTO saved_id, saved_at;
  END IF;

  IF saved_id IS NULL THEN RETURN; END IF;

  INSERT INTO public.workout_power_distribution (workout_id, buckets)
  VALUES (saved_id, p_buckets)
  ON CONFLICT (workout_id) DO UPDATE SET buckets = EXCLUDED.buckets;

  RETURN QUERY SELECT saved_id, saved_at;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_concept2_webhook_workout(
  uuid, text, uuid, text, uuid, timestamptz, jsonb, jsonb
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_concept2_webhook_workout(
  uuid, text, uuid, text, uuid, timestamptz, jsonb, jsonb
) TO service_role;
