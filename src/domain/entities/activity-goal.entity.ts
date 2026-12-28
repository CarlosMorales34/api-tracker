export interface ActivityGoal {
  activityId: string;
  weeklyHours: number;
  // Weekdays off, 0 = Sunday ... 6 = Saturday (Date#getUTCDay()).
  restDays: number[];
}
