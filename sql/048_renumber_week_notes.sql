-- Week 1 is now the first week that starts inside the year. Weekly notes are
-- stored by week number, so they move down one to stay on the same dates.
--
-- Run ONCE, when the API with the new rule is deployed. A second run stops at
-- the first statement because the backup table already exists.
-- Select the database before running it.

CREATE TABLE _bak_week_notes_renumber AS SELECT * FROM week_notes;

-- The old week 1 becomes week 52 of the previous year. `year` must be assigned
-- before `week_number`, and rows must move from oldest to newest.
UPDATE week_notes
SET year = IF(week_number = 1, year - 1, year),
    week_number = IF(week_number = 1, 52, week_number - 1),
    updated_at = updated_at
WHERE year BETWEEN 2024 AND 2027
ORDER BY year, week_number;
