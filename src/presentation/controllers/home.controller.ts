import { Request, Response } from 'express';
import { GetHomeSummaryUseCase } from '../../application/use-cases/home/get-home-summary.use-case';
import { resolveUserToday } from '../../shared/utils/week';

export class HomeController {
  constructor(private readonly getHomeSummaryUseCase: GetHomeSummaryUseCase) {}

  getSummary = async (req: Request, res: Response): Promise<void> => {
    const userToday = resolveUserToday(req.get('x-local-date'));
    const summary = await this.getHomeSummaryUseCase.execute(req.user!.id, userToday);
    res.status(200).json(summary);
  };
}
