-- Stopwatch of an activity: one running per user. Additive and safe to run
-- again. Without the table the API keeps working and the stopwatch is hidden.
CREATE TABLE IF NOT EXISTS activity_timers (
  user_id CHAR(36) NOT NULL,
  activity_id CHAR(36) NOT NULL,
  started_date DATE NOT NULL,
  started_time TIME NOT NULL,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_activity_timers_activity FOREIGN KEY (activity_id) REFERENCES activities (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
