-- Dropping the table loses only logo rows; the stored objects were already
-- unreachable and are removed by an object-storage sweep, not a DB change.
DROP TABLE "org_logos";
