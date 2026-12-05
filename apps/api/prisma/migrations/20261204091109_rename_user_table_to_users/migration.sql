BEGIN;

-- Rename the existing table while keeping its rows and foreign key references.
ALTER TABLE "user" RENAME TO "users";

-- Keep the primary key and unique index names aligned with the Prisma mapping.
ALTER TABLE "users" RENAME CONSTRAINT "user_pkey" TO "users_pkey";
ALTER INDEX "user_email_key" RENAME TO "users_email_key";

COMMIT;
