# Concept2 publication preview

A signed-in athlete can preview the Concept2 payload for an eligible workout they own.
The handler reads `workout_logs` using the athlete's Supabase session and an explicit
owner filter. It uses the completed-workout mapper tested on the Concept2 development
logbook. It needs the standard Supabase URL and anon key supplied at runtime.

Send `POST` with a Supabase session bearer token and a JSON body containing
`workout_id`, `timezone`, `weight_class` (`H` or `L`) and `privacy`
(`private`, `partners`, `logged_in` or `everyone`). The response contains
the workout ID and the proposed payload. The endpoint performs no Concept2 API calls
or database writes. Treat the payload as a preview of the current row.

Actual publishing needs a durable dispatch claim tied to the confirmed workout
version and linked account. The production sync worker also needs to reconcile
the provider's exact result ID with the original LC workout, including when the
webhook arrives before the publish request completes. Production OAuth and an
authorized write/read-back are separate rollout checks.
