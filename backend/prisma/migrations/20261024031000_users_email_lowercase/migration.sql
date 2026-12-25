-- Login lowercases the submitted email and looks it up with an exact match, so a stored email
-- with capitals could never log in. Enforce lowercase storage at the database level.
UPDATE "users" SET "email" = lower("email") WHERE "email" <> lower("email");
ALTER TABLE "users" ADD CONSTRAINT "users_email_lowercase" CHECK ("email" = lower("email"));
