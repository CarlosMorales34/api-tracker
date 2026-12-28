import { TimerSegment } from '../../../domain/repositories/activity-timer.repository';
import { DomainError } from '../../../domain/errors/domain.error';

const DAY_MINUTES = 24 * 60;

const minutesOf = (date: string, time: string) =>
  Date.parse(`${date}T${time}:00Z`) / 60000;

const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + DAY_MINUTES * 60000).toISOString().slice(0, 10);

// The blocks a stopwatch leaves in the schedule: one per calendar day. A block
// that reaches midnight ends at '00:00', as typed schedules do.
export function timerSegments(startDate: string, startTime: string, endDate: string, endTime: string): TimerSegment[] {
  const length = minutesOf(endDate, endTime) - minutesOf(startDate, startTime);
  if (!(length >= 0)) throw new DomainError('La hora de fin no puede ser anterior al inicio');
  if (length >= DAY_MINUTES) throw new DomainError('El cronómetro no puede durar 24 horas o más');
  if (length === 0) return [];
  if (startDate === endDate) return [{ date: startDate, start: startTime, end: endTime }];

  const first = { date: startDate, start: startTime, end: '00:00' };
  // A start at midnight sharp is a whole first day, ruled out above.
  return endTime === '00:00' && endDate === nextDay(startDate)
    ? [first]
    : [first, { date: endDate, start: '00:00', end: endTime }];
}
