import { CardInstallmentRepository } from '../../../domain/repositories/card-installment.repository';

export class DeleteCardInstallmentUseCase {
  constructor(private readonly installmentRepository: CardInstallmentRepository) {}

  execute(userId: string, planId: string): Promise<void> {
    return this.installmentRepository.delete(userId, planId);
  }
}
