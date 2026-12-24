CREATE OR REPLACE FUNCTION public.update_user_stats()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  -- Update user stats when workout is logged
  IF TG_OP = 'INSERT' THEN
    UPDATE public.user_profiles
    SET
      total_workouts = total_workouts + 1,
      total_distance_meters = total_distance_meters + COALESCE(NEW.distance_meters, 0),
      total_time_minutes = total_time_minutes + COALESCE(NEW.duration_minutes, 0),
      updated_at = NOW()
    WHERE user_id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$function$;
