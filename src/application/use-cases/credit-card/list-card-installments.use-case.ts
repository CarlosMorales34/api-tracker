import { CardInstallmentRepository } from '../../../domain/repositories/card-installment.repository';
import { CreditCardRepository } from '../../../domain/repositories/credit-card.repository';
import {
  installmentCents,
  installmentDueDate,
  toCents,
  unpaidInstallmentsCents,
} from '../../../shared/utils/finance-calculations';

export interface CardInstallmentView {
  id: string;
  cardId: string;
  name: string;
  totalAmount: number;
  months: number;
  paidCount: number;
  purchaseDate: string;
  // null when the purchase is fully paid.
  nextNumber: number | null;
  nextAmount: number | null;
  nextDueDate: string | null;
  remainingMonths: number;
  remainingAmount: number;
}

export class ListCardInstallmentsUseCase {
  constructor(
    private readonly creditCardRepository: CreditCardRepository,
    private readonly installmentRepository: CardInstallmentRepository,
  ) {}

  async execute(userId: string): Promise<{ available: boolean; purchases: CardInstallmentView[] }> {
    if (!(await this.installmentRepository.isAvailable())) return { available: false, purchases: [] };

    const [plans, cards] = await Promise.all([
      this.installmentRepository.findAllByUserId(userId),
      this.creditCardRepository.findAllByUserId(userId),
    ]);
    const dueDays = new Map(cards.map((card) => [card.id, card.dueDay]));

    const purchases = plans.flatMap((plan) => {
      const dueDay = dueDays.get(plan.cardId);
      if (dueDay === undefined) return [];
      const totalCents = toCents(plan.totalAmount);
      const next = plan.paidCount < plan.months ? plan.paidCount + 1 : null;
      return [
        {
          id: plan.id,
          cardId: plan.cardId,
          name: plan.name,
          totalAmount: plan.totalAmount,
          months: plan.months,
          paidCount: plan.paidCount,
          purchaseDate: plan.purchaseDate,
          nextNumber: next,
          nextAmount: next === null ? null : installmentCents(totalCents, plan.months, next) / 100,
          nextDueDate: next === null ? null : installmentDueDate(plan.firstDueDate, dueDay, next),
          remainingMonths: plan.months - plan.paidCount,
          remainingAmount: unpaidInstallmentsCents(totalCents, plan.months, plan.paidCount) / 100,
        },
      ];
    });

    return { available: true, purchases };
  }
}
