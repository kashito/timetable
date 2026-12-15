# Homework postponement rollout

Code deployment does **not** make the new teacher action available. The entire
server data directory remains excluded from deployment, including its existing
access configuration. Do not weaken those exclusions or replace that config.

1. On the independently verified timetable document root, preserve and inspect
   the existing data-directory Apache config. Merge only the protection for
   raw lesson records (including copies) and the raw attachment storage paths.
   The tracked data/.htaccess shows the intended rules, not an overwrite source.
   Canonical student/teacher links continue to use the PHP download route.
2. Verify ordinary unauthenticated HTTP **HEAD** requests to the existing raw
   lesson record and authorized synthetic upload can no longer return the file
   (403 or 404); do not retrieve real record content. Check inherited/backup
   paths protected by the same rules. Verify ordinary timetable, staff record
   endpoint, and an active homework attachment through the PHP route still work.
   Do not enable if the host does not honor the rules.
3. Deploy the reviewed code through the existing preview/checksum gates. Only
   after the HTTP verification, configure server-local
   data/homework_postponement_config.php as the usual guarded JSON:
   first line PHP exit guard, then {"verifiedPrivateRoutes":true}.
   The config is off by default; completion and restoration remain available.
4. Recheck the rollout using synthetic data on an isolated instance; never
   postpone a real pupil's homework as a smoke test. On rollback, disable the
   config first. Leave raw-file restrictions in place; do not revert to a build
   exposing postponed homework before those tasks are restored or otherwise
   protected.
