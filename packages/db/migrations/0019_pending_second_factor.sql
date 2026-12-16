ALTER TABLE "control"."twoFactor" ADD COLUMN "pendingSecret" text;--> statement-breakpoint
ALTER TABLE "control"."twoFactor" ADD COLUMN "pendingSecretAt" timestamp;