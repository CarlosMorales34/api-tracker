import { Router, RequestHandler } from 'express';
import { FinanceDebtController } from '../controllers/finance-debt.controller';
import { IdempotencyRepository } from '../../domain/repositories/idempotency.repository';
import { idempotency } from '../middlewares/idempotency.middleware';
import { validateBody } from '../middlewares/validate.middleware';
import {
  createDebtRecordSchema,
  createDebtSchema,
  updateDebtRecordSchema,
  updateDebtSchema,
} from '../validators/finance-debt.validators';

const CREATE_DEBT_ROUTE = 'finance-debts:create';
const CREATE_RECORD_ROUTE = 'finance-debt-records:create';

/**
 * @openapi
 * /api/finance/debts:
 *   get:
 *     tags: [Finance]
 *     summary: Control de deudas del usuario (no mueve cartera, gastos ni patrimonio)
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: "{ available, debts: [{ id, name, amount, annualRate, monthlyPayment, paid, remaining, records }], totalRemaining }" }
 *   post:
 *     tags: [Finance]
 *     summary: Registrar una deuda (name, amount, annualRate?, monthlyPayment?)
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       201: { description: Deuda creada }
 * /api/finance/debts/{id}:
 *   patch:
 *     tags: [Finance]
 *     summary: Editar una deuda
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Deuda actualizada }
 *   delete:
 *     tags: [Finance]
 *     summary: Borrar una deuda y sus abonos
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       204: { description: Deuda eliminada }
 * /api/finance/debts/{id}/payments:
 *   post:
 *     tags: [Finance]
 *     summary: Registrar un abono (date, amount, interestAmount?)
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       201: { description: Abono registrado }
 * /api/finance/debts/payments/{recordId}:
 *   patch:
 *     tags: [Finance]
 *     summary: Editar un abono, incluida su fecha
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Abono actualizado }
 *   delete:
 *     tags: [Finance]
 *     summary: Borrar un abono
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       204: { description: Abono eliminado }
 */
export function financeDebtRoutes(
  controller: FinanceDebtController,
  authenticateMiddleware: RequestHandler,
  idempotencyRepository: IdempotencyRepository,
): Router {
  const router = Router();
  router.use(authenticateMiddleware);

  router.get('/', controller.list);
  router.post('/', idempotency(idempotencyRepository, CREATE_DEBT_ROUTE), validateBody(createDebtSchema), controller.create);
  router.patch('/payments/:recordId', validateBody(updateDebtRecordSchema), controller.updateRecord);
  router.delete('/payments/:recordId', controller.deleteRecord);
  router.patch('/:id', validateBody(updateDebtSchema), controller.update);
  router.delete('/:id', controller.delete);
  router.post(
    '/:id/payments',
    idempotency(idempotencyRepository, CREATE_RECORD_ROUTE),
    validateBody(createDebtRecordSchema),
    controller.createRecord,
  );

  return router;
}
