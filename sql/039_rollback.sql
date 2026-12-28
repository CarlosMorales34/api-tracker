-- Rollback of 039_activity_goals.sql. Run only on explicit request: it deletes
-- every saved goal. Activities and logged hours are not touched.
DROP TABLE IF EXISTS activity_goals;
