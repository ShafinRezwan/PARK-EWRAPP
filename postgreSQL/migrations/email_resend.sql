-- Allow confirmed email resends while preventing
-- simultaneous email submissions for the same EWR.
-- Existing email history is preserved.

BEGIN;

DROP INDEX IF EXISTS public."EWREmailLog_active_send_idx";

CREATE UNIQUE INDEX "EWREmailLog_active_send_idx"
ON public."EWREmailLog" ("reportId")
WHERE "status" = 'SENDING';

COMMIT;