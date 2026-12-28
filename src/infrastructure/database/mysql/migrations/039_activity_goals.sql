-- Weekly hour goal and rest weekdays per activity. Additive and safe to run
-- more than once: it only creates the table if it is missing. Without it the
-- API keeps working and goals are reported as unavailable.
CREATE TABLE IF NOT EXISTS activity_goals (
  activity_id CHAR(36) NOT NULL PRIMARY KEY,
  weekly_hours DECIMAL(5,2) NOT NULL,
  -- Comma separated weekdays, 0 = Sunday ... 6 = Saturday.
  rest_days VARCHAR(20) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_activity_goals_activity
    FOREIGN KEY (activity_id) REFERENCES activities (id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
