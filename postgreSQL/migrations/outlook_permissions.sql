BEGIN;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public."MicrosoftAccount"
TO :"app_user";

GRANT SELECT, INSERT, UPDATE
ON TABLE public."EWREmailLog"
TO :"app_user";

COMMIT;