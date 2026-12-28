// The stopwatch of an activity. Date and time are the user's own clock, the
// same one typed schedules use.
export interface ActivityTimer {
  activityId: string;
  date: string; // 'YYYY-MM-DD'
  time: string; // 'HH:MM'
}

export interface TimerSegment {
  date: string;
  start: string;
  end: string;
}

export interface ActivityTimerRepository {
  // False until the timer table exists.
  isAvailable(): Promise<boolean>;
  findByUser(userId: string): Promise<ActivityTimer | null>;
  create(userId: string, timer: ActivityTimer): Promise<void>;
  delete(userId: string): Promise<void>;
  // Removes the timer and adds its blocks in one step; does nothing when that
  // timer is already gone.
  finish(userId: string, timer: ActivityTimer, segments: TimerSegment[]): Promise<void>;
}
