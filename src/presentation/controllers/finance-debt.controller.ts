import { Request, Response } from 'express';
import { DebtRecordsUseCase } from '../../application/use-cases/finance/debts/debt-records.use-case';
import { DebtsUseCase } from '../../application/use-cases/finance/debts/debts.use-case';

export class FinanceDebtController {
  constructor(
    private readonly debts: DebtsUseCase,
    private readonly records: DebtRecordsUseCase,
  ) {}

  list = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.debts.list(req.user!.id));
  };

  create = async (req: Request, res: Response): Promise<void> => {
    res.status(201).json(await this.debts.create(req.user!.id, req.body));
  };

  update = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.debts.update(req.user!.id, param(req, 'id'), req.body));
  };

  delete = async (req: Request, res: Response): Promise<void> => {
    await this.debts.delete(req.user!.id, param(req, 'id'));
    res.status(204).send();
  };

  createRecord = async (req: Request, res: Response): Promise<void> => {
    res.status(201).json(await this.records.create(req.user!.id, param(req, 'id'), req.body));
  };

  updateRecord = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.records.update(req.user!.id, param(req, 'recordId'), req.body));
  };

  deleteRecord = async (req: Request, res: Response): Promise<void> => {
    await this.records.delete(req.user!.id, param(req, 'recordId'));
    res.status(204).send();
  };
}

function param(req: Request, key: string): string {
  return String(req.params[key]);
}
