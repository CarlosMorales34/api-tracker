import { Request, Response } from 'express';
import { CreateExpenseCategoryUseCase } from '../../application/use-cases/expenses/create-expense-category.use-case';
import { DeleteExpenseCategoryUseCase } from '../../application/use-cases/expenses/delete-expense-category.use-case';
import { GetMonthlyTrendUseCase } from '../../application/use-cases/expenses/get-monthly-trend.use-case';
import { GetSpendingByCategoryUseCase } from '../../application/use-cases/expenses/get-spending-by-category.use-case';
import { ListExpenseCategoriesUseCase } from '../../application/use-cases/expenses/list-expense-categories.use-case';
import { RenameExpenseCategoryUseCase } from '../../application/use-cases/expenses/rename-expense-category.use-case';
import { expenseTrendQuerySchema, spendingByCategoryQuerySchema } from '../validators/expenses.validators';

export class ExpenseCategoriesController {
  constructor(
    private readonly listCategoriesUseCase: ListExpenseCategoriesUseCase,
    private readonly createCategoryUseCase: CreateExpenseCategoryUseCase,
    private readonly renameCategoryUseCase: RenameExpenseCategoryUseCase,
    private readonly deleteCategoryUseCase: DeleteExpenseCategoryUseCase,
    private readonly spendingByCategoryUseCase: GetSpendingByCategoryUseCase,
    private readonly monthlyTrendUseCase: GetMonthlyTrendUseCase,
  ) {}

  list = async (req: Request, res: Response): Promise<void> => {
    const { available, categories } = await this.listCategoriesUseCase.execute(req.user!.id);
    res.status(200).json({ available, categories: categories.map((category) => category.toJSON()) });
  };

  create = async (req: Request, res: Response): Promise<void> => {
    const category = await this.createCategoryUseCase.execute(req.user!.id, req.body.name);
    res.status(201).json(category.toJSON());
  };

  rename = async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    if (typeof id !== 'string' || id.length === 0) {
      res.status(400).json({ message: 'id route param is required' });
      return;
    }

    const category = await this.renameCategoryUseCase.execute(req.user!.id, id, req.body.name);
    res.status(200).json(category.toJSON());
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    if (typeof id !== 'string' || id.length === 0) {
      res.status(400).json({ message: 'id route param is required' });
      return;
    }

    await this.deleteCategoryUseCase.execute(req.user!.id, id);
    res.status(204).send();
  };

  spending = async (req: Request, res: Response): Promise<void> => {
    const query = spendingByCategoryQuerySchema.safeParse(req.query);
    if (!query.success) {
      res.status(400).json({ message: 'month query param must be a valid YYYY-MM month' });
      return;
    }

    res.status(200).json(await this.spendingByCategoryUseCase.execute(req.user!.id, query.data.month));
  };

  trend = async (req: Request, res: Response): Promise<void> => {
    const query = expenseTrendQuerySchema.safeParse(req.query);
    if (!query.success) {
      res.status(400).json({ message: 'months query param must be an integer between 1 and 12' });
      return;
    }

    res.status(200).json(await this.monthlyTrendUseCase.execute(req.user!.id, query.data.months));
  };
}
