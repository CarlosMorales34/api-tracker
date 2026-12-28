import { Request, Response } from 'express';
import { ActivityTimerUseCase } from '../../application/use-cases/activity-timer/activity-timer.use-case';

export class ActivityTimerController {
  constructor(private readonly activityTimerUseCase: ActivityTimerUseCase) {}

  get = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.activityTimerUseCase.get(req.user!.id));
  };

  start = async (req: Request, res: Response): Promise<void> => {
    res.status(201).json(await this.activityTimerUseCase.start(req.user!.id, req.body));
  };

  stop = async (req: Request, res: Response): Promise<void> => {
    await this.activityTimerUseCase.stop(req.user!.id, req.body);
    res.status(204).send();
  };

  cancel = async (req: Request, res: Response): Promise<void> => {
    await this.activityTimerUseCase.cancel(req.user!.id);
    res.status(204).send();
  };
}
