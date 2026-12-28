import { Request, Response } from 'express';
import { GetPaymentPlanUseCase } from '../../application/use-cases/finance/get-payment-plan.use-case';
import { RecordScheduledPaymentUseCase } from '../../application/use-cases/finance/record-scheduled-payment.use-case';

export class PaymentPlanController {
  constructor(
    private readonly getPaymentPlanUseCase: GetPaymentPlanUseCase,
    private readonly recordScheduledPaymentUseCase: RecordScheduledPaymentUseCase,
  ) {}

  get = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.getPaymentPlanUseCase.execute(req.user!.id));
  };

  pay = async (req: Request, res: Response): Promise<void> => {
    await this.recordScheduledPaymentUseCase.pay(req.user!.id, req.body);
    res.status(204).send();
  };

  correct = async (req: Request, res: Response): Promise<void> => {
    await this.recordScheduledPaymentUseCase.correct(req.user!.id, req.body);
    res.status(204).send();
  };

  undo = async (req: Request, res: Response): Promise<void> => {
    await this.recordScheduledPaymentUseCase.undo(req.user!.id, req.body);
    res.status(204).send();
  };
}
