import { ActivityRepository } from '../../../domain/repositories/activity.repository';
import { ActivityCategoryRepository } from '../../../domain/repositories/activity-category.repository';
import { ActivityTimer, ActivityTimerRepository } from '../../../domain/repositories/activity-timer.repository';
import { DomainError, NotFoundError } from '../../../domain/errors/domain.error';
import { todayDateOnly } from '../../../shared/utils/week';
import { timerSegments } from './timer-segments';

export interface ActivityTimerState {
  available: boolean;
  timer: (ActivityTimer & { activityName?: string }) | null;
}

const MAX_UNATTENDED_MINUTES = 16 * 60;

const daysFrom = (today: string, date: string) => (Date.parse(date) - Date.parse(today)) / 86400000;

export class ActivityTimerUseCase {
  constructor(
    private readonly activityRepository: ActivityRepository,
    private readonly activityCategoryRepository: ActivityCategoryRepository,
    private readonly timerRepository: ActivityTimerRepository,
  ) {}

  async get(userId: string): Promise<ActivityTimerState> {
    if (!(await this.timerRepository.isAvailable())) return { available: false, timer: null };
    const timer = await this.timerRepository.findByUser(userId);
    if (!timer) return { available: true, timer: null };
    // The name, so the stopwatch can be shown on any screen.
    const activity = await this.activityRepository.findById(timer.activityId);
    return { available: true, timer: { ...timer, activityName: activity?.name } };
  }

  async start(userId: string, timer: ActivityTimer, today: string = todayDateOnly()): Promise<ActivityTimer> {
    await this.requireAvailable();
    const activity = await this.activityRepository.findById(timer.activityId);
    const category = activity && (await this.activityCategoryRepository.findById(activity.categoryId));
    if (!category || category.userId !== userId) throw new NotFoundError('Activity', timer.activityId);
    // The device may be a day away from the app's time zone, never more.
    if (!(Math.abs(daysFrom(today, timer.date)) <= 1)) throw new DomainError('El cronómetro solo puede iniciar hoy');
    // Starting another one stops and saves the one running.
    const running = await this.timerRepository.findByUser(userId);
    if (running) {
      if (running.activityId === timer.activityId) return running;
      const minutes = (Date.parse(`${timer.date}T${timer.time}Z`) - Date.parse(`${running.date}T${running.time}Z`)) / 60000;
      if (minutes > MAX_UNATTENDED_MINUTES) {
        throw new DomainError('El cronómetro anterior lleva más de 16 h: detenlo e indica cuándo terminaste');
      }
      await this.timerRepository.finish(userId, running, timerSegments(running.date, running.time, timer.date, timer.time));
    }
    await this.timerRepository.create(userId, timer);
    return timer;
  }

  async stop(userId: string, end: { date: string; time: string }, today: string = todayDateOnly()): Promise<void> {
    await this.requireAvailable();
    const timer = await this.timerRepository.findByUser(userId);
    if (!timer) return;
    if (!(daysFrom(today, end.date) <= 1)) throw new DomainError('La hora de fin no puede estar en el futuro');
    await this.timerRepository.finish(userId, timer, timerSegments(timer.date, timer.time, end.date, end.time));
  }

  async cancel(userId: string): Promise<void> {
    await this.requireAvailable();
    await this.timerRepository.delete(userId);
  }

  private async requireAvailable(): Promise<void> {
    if (!(await this.timerRepository.isAvailable())) throw new DomainError('El cronómetro todavía no está disponible');
  }
}
