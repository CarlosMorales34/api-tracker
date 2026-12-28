import { CreditCard } from '../../../domain/entities/credit-card.entity';
import { CreditCardRepository } from '../../../domain/repositories/credit-card.repository';
import { NotFoundError } from '../../../domain/errors/domain.error';
import { UpdateCreditCardDto } from '../../dtos/update-credit-card.dto';

export class UpdateCreditCardUseCase {
  constructor(private readonly creditCardRepository: CreditCardRepository) {}

  async execute(userId: string, id: string, dto: UpdateCreditCardDto & { cutOffDay?: number | null }): Promise<CreditCard> {
    const owed = dto.amountOwed;
    const onlyBalance =
      owed !== undefined && [dto.name, dto.creditLimit, dto.dueDay, dto.cutOffDay].every((value) => value === undefined);
    // amountOwed pasa por reconciliación (deja un FinanceAdjustment
    // auditable) en vez del UPDATE directo que usan name/creditLimit/dueDay/cutOffDay.
    const reconcile = async (): Promise<CreditCard> =>
      (await this.creditCardRepository.reconcileAmountOwed(userId, id, owed!, dto.reason ?? null)).card;
    if (onlyBalance) return reconcile();

    const card = await this.creditCardRepository.findById(id);
    if (!card || card.userId !== userId) {
      throw new NotFoundError('CreditCard', id);
    }

    // Los campos van primero: si no se pueden guardar, el saldo no se mueve.
    card.applyUpdate({ name: dto.name, creditLimit: dto.creditLimit, dueDay: dto.dueDay, cutOffDay: dto.cutOffDay });
    await this.creditCardRepository.update(card);
    return owed === undefined ? card : reconcile();
  }
}
