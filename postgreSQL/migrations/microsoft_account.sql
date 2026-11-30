
CREATE TABLE public."MicrosoftAccount" (
    "id" TEXT PRIMARY KEY,
    "userId" TEXT NOT NULL UNIQUE,
    "microsoftObjectId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "homeAccountId" TEXT NOT NULL,
    "encryptedTokenCache" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT "MicrosoftAccount_userId_fkey"
        FOREIGN KEY ("userId")
        REFERENCES public."User"("id")
        ON DELETE CASCADE,

    CONSTRAINT "MicrosoftAccount_identity_key"
        UNIQUE ("tenantId", "microsoftObjectId")
);