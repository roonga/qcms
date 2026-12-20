ALTER TABLE "control"."agent_actions" ADD COLUMN "touched_elements" text[];
-- No grant: the table-level INSERT and SELECT grants of 0007 cover a new column.
