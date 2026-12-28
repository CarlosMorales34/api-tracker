import { Request, Response } from 'express';
import { CreateCreditCardUseCase } from '../../application/use-cases/credit-card/create-credit-card.use-case';
import { ListCreditCardsUseCase } from '../../application/use-cases/credit-card/list-credit-cards.use-case';
import { UpdateCreditCardUseCase } from '../../application/use-cases/credit-card/update-credit-card.use-case';
import { DeleteCreditCardUseCase } from '../../application/use-cases/credit-card/delete-credit-card.use-case';
import { ListCardInstallmentsUseCase } from '../../application/use-cases/credit-card/list-card-installments.use-case';
import { CreateCardInstallmentUseCase } from '../../application/use-cases/credit-card/create-card-installment.use-case';
import { PayCardInstallmentUseCase } from '../../application/use-cases/credit-card/pay-card-installment.use-case';
import { DeleteCardInstallmentUseCase } from '../../application/use-cases/credit-card/delete-card-installment.use-case';

export class CreditCardController {
  constructor(
    private readonly createCreditCardUseCase: CreateCreditCardUseCase,
    private readonly listCreditCardsUseCase: ListCreditCardsUseCase,
    private readonly updateCreditCardUseCase: UpdateCreditCardUseCase,
    private readonly deleteCreditCardUseCase: DeleteCreditCardUseCase,
    private readonly listCardInstallmentsUseCase: ListCardInstallmentsUseCase,
    private readonly createCardInstallmentUseCase: CreateCardInstallmentUseCase,
    private readonly payCardInstallmentUseCase: PayCardInstallmentUseCase,
    private readonly deleteCardInstallmentUseCase: DeleteCardInstallmentUseCase,
  ) {}

  create = async (req: Request, res: Response): Promise<void> => {
    const card = await this.createCreditCardUseCase.execute(req.user!.id, req.body);
    res.status(201).json(card.toJSON());
  };

  list = async (req: Request, res: Response): Promise<void> => {
    const cards = await this.listCreditCardsUseCase.execute(req.user!.id);
    res.status(200).json(cards.map((card) => card.toJSON()));
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    if (typeof id !== 'string' || id.length === 0) {
      res.status(400).json({ message: 'id route param is required' });
      return;
    }

    const card = await this.updateCreditCardUseCase.execute(req.user!.id, id, req.body);
    res.status(200).json(card.toJSON());
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    if (typeof id !== 'string' || id.length === 0) {
      res.status(400).json({ message: 'id route param is required' });
      return;
    }

    await this.deleteCreditCardUseCase.execute(req.user!.id, id);
    res.status(204).send();
  };

  listInstallments = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.listCardInstallmentsUseCase.execute(req.user!.id));
  };

  createInstallment = async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    if (typeof id !== 'string' || id.length === 0) {
      res.status(400).json({ message: 'id route param is required' });
      return;
    }

    res.status(201).json(await this.createCardInstallmentUseCase.execute(req.user!.id, id, req.body));
  };

  payInstallment = async (req: Request, res: Response): Promise<void> => {
    const { purchaseId } = req.params;
    if (typeof purchaseId !== 'string' || purchaseId.length === 0) {
      res.status(400).json({ message: 'purchaseId route param is required' });
      return;
    }

    const { number, adjustBalances } = req.body;
    res.status(200).json(await this.payCardInstallmentUseCase.execute(req.user!.id, purchaseId, number, adjustBalances));
  };

  removeInstallment = async (req: Request, res: Response): Promise<void> => {
    const { purchaseId } = req.params;
    if (typeof purchaseId !== 'string' || purchaseId.length === 0) {
      res.status(400).json({ message: 'purchaseId route param is required' });
      return;
    }

    await this.deleteCardInstallmentUseCase.execute(req.user!.id, purchaseId);
    res.status(204).send();
  };
}
