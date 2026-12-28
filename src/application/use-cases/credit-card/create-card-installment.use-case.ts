import { randomUUID } from 'node:crypto';
import { CardInstallmentPlan } from '../../../domain/entities/card-installment.entity';
import { DomainError, NotFoundError } from '../../../domain/errors/domain.error';
import { CardInstallmentRepository } from '../../../domain/repositories/card-installment.repository';
import { CreditCardRepository } from '../../../domain/repositories/credit-card.repository';
import { firstInstallmentDueDate, toCents } from '../../../shared/utils/finance-calculations';
import { isValidDateOnly, todayDateOnly } from '../../../shared/utils/week';

export interface CreateCardInstallmentInput {
  name: string;
  totalAmount: number;
  months: number;
  purchaseDate: string;
  // For a purchase already running.
  paidInstallments?: number;
  // True when the card's "Por pagar" already holds what is left of it.
  alreadyInBalance?: boolean;
}

export class CreateCardInstallmentUseCase {
  constructor(
    private readonly creditCardRepository: CreditCardRepository,
    private readonly installmentRepository: CardInstallmentRepository,
  ) {}

  async execute(userId: string, cardId: string, input: CreateCardInstallmentInput): Promise<CardInstallmentPlan> {
    const card = await this.creditCardRepository.findById(cardId);
    if (!card || card.userId !== userId) throw new NotFoundError('CreditCard', cardId);

    const paidCount = input.paidInstallments ?? 0;
    const cents = toCents(input.totalAmount);
    if (!input.name.trim()) throw new DomainError('Ponle nombre a la compra');
    if (!Number.isInteger(input.months) || input.months < 2 || input.months > 60) {
      throw new DomainError('Los meses deben estar entre 2 y 60');
    }
    if (!Number.isInteger(paidCount) || paidCount < 0 || paidCount >= input.months) {
      throw new DomainError('Las mensualidades pagadas deben ser menos que los meses');
    }
    if (!Number.isFinite(input.totalAmount) || cents < input.months || Math.abs(input.totalAmount * 100 - cents) > 1e-6) {
      throw new DomainError('El total debe ser un monto positivo con máximo dos decimales');
    }
    if (!isValidDateOnly(input.purchaseDate) || input.purchaseDate > todayDateOnly()) {
      throw new DomainError('La fecha de compra debe ser de hoy o anterior');
    }

    const plan: CardInstallmentPlan = {
      id: randomUUID(),
      userId,
      cardId,
      name: input.name.trim(),
      totalAmount: cents / 100,
      months: input.months,
      paidCount,
      purchaseDate: input.purchaseDate,
      firstDueDate: firstInstallmentDueDate(input.purchaseDate, card.cutOffDay ?? null, card.dueDay),
      addedToBalance: !input.alreadyInBalance,
    };
    await this.installmentRepository.create(plan);
    return plan;
  }
}
