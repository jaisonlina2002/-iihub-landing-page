-- Reversible: dropping the table loses only course rows; department rows
-- are untouched (the relationship was SET NULL, never cascading).
DROP TABLE "institution_courses";
