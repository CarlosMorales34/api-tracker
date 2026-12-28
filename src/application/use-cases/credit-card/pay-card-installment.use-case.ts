import { CardInstallmentRepository } from '../../../domain/repositories/card-installment.repository';

export class PayCardInstallmentUseCase {
  constructor(private readonly installmentRepository: CardInstallmentRepository) {}

  execute(userId: string, planId: string, number: number, adjustBalances: boolean): Promise<{ alreadyPaid: boolean }> {
    return this.installmentRepository.pay(userId, planId, number, adjustBalances);
  }
}
