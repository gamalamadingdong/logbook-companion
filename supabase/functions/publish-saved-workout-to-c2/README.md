# Production Concept2 publishing pilot

The saved RowErg workout screen previews a private result and asks for confirmation. The function verifies the Logbook Companion session, checks workout ownership, and uses the athlete's existing production Concept2 connection. The same function serves the production website and the iOS build.

1. Apply the reviewed `20261218183000_concept2_production_publication.sql` migration.
2. Deploy `publish-saved-workout-to-c2` with gateway JWT verification disabled. The handler verifies the Supabase bearer token through Auth on every request that accesses data. Deploy the imported preview handler and shared mapper with the function.
3. Set `CONCEPT2_PRODUCTION_PILOT_USER_ID` to the pilot athlete's Supabase user ID using the production project's Edge Function secrets. With this setting absent, the endpoint reports that the pilot is unavailable. Removing it disables the pilot.
4. Archive from the merged `main` commit using the iOS Beta Archive workflow. Use the reviewed archive for TestFlight. Verify the installed build's source before testing.
5. Sign in as the pilot athlete, save a real completed RowErg workout, preview it, and confirm one private publication. Record the Concept2 result ID and original Logbook Companion workout ID. Run production sync again and verify that the original workout still owns the result ID and appears once.

The function uses a current token from the existing production connection. When it has expired, run the existing production sync on the website to refresh it. An uncertain request remains held. If an exact result ID is available, use **Verify result** to retry the read without repeating the write.
