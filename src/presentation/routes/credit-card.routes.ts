import { Router, RequestHandler } from 'express';
import { CreditCardController } from '../controllers/credit-card.controller';
import { IdempotencyRepository } from '../../domain/repositories/idempotency.repository';
import { idempotency } from '../middlewares/idempotency.middleware';
import { validateBody } from '../middlewares/validate.middleware';
import {
  createCardInstallmentSchema,
  createCreditCardSchema,
  payCardInstallmentSchema,
  updateCreditCardSchema,
} from '../validators/credit-card.validators';

const CREATE_CREDIT_CARD_ROUTE = 'credit-cards:create';
const CREATE_INSTALLMENT_ROUTE = 'credit-card-installments:create';

/**
 * @openapi
 * components:
 *   schemas:
 *     CreditCard:
 *       type: object
 *       properties:
 *         id: { type: string, format: uuid }
 *         name: { type: string }
 *         creditLimit: { type: number }
 *         dueDay:
 *           type: integer
 *           description: Día del mes (1-31) en que vence el pago.
 *         cutOffDay:
 *           type: integer
 *           nullable: true
 *           description: Día de corte (1-31); null si no se ha capturado.
 *         amountOwed: { type: number }
 *         available:
 *           type: number
 *           description: creditLimit - amountOwed (calculado).
 */
export function creditCardRoutes(
  controller: CreditCardController,
  authenticateMiddleware: RequestHandler,
  idempotencyRepository: IdempotencyRepository,
): Router {
  const router = Router();
  router.use(authenticateMiddleware);

  /**
   * @openapi
   * /api/credit-cards:
   *   post:
   *     tags: [Credit Cards]
   *     summary: Crear una tarjeta de crédito del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: header
   *         name: Idempotency-Key
   *         required: false
   *         schema: { type: string }
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [name, creditLimit, dueDay]
   *             properties:
   *               name: { type: string, maxLength: 150 }
   *               creditLimit: { type: number, exclusiveMinimum: 0 }
   *               dueDay: { type: integer, minimum: 1, maximum: 31 }
   *               cutOffDay: { type: integer, minimum: 1, maximum: 31, nullable: true }
   *               amountOwed: { type: number, minimum: 0 }
   *     responses:
   *       201:
   *         description: Tarjeta creada
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/CreditCard' }
   *       400:
   *         description: Body inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.post(
    '/',
    idempotency(idempotencyRepository, CREATE_CREDIT_CARD_ROUTE),
    validateBody(createCreditCardSchema),
    controller.create,
  );

  /**
   * @openapi
   * /api/credit-cards:
   *   get:
   *     tags: [Credit Cards]
   *     summary: Listar las tarjetas de crédito del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: Tarjetas del usuario
   *         content:
   *           application/json:
   *             schema: { type: array, items: { $ref: '#/components/schemas/CreditCard' } }
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.get('/', controller.list);

  /**
   * @openapi
   * /api/credit-cards/{id}:
   *   patch:
   *     tags: [Credit Cards]
   *     summary: Actualizar una tarjeta de crédito propia del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: string, format: uuid }
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               name: { type: string, maxLength: 150 }
   *               creditLimit: { type: number, exclusiveMinimum: 0 }
   *               dueDay: { type: integer, minimum: 1, maximum: 31 }
   *               cutOffDay: { type: integer, minimum: 1, maximum: 31, nullable: true }
   *               amountOwed: { type: number, minimum: 0 }
   *     responses:
   *       200:
   *         description: Tarjeta actualizada
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/CreditCard' }
   *       400:
   *         description: Body inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   *       404:
   *         description: id no existe o no pertenece al usuario autenticado
   */
  router.patch('/:id', validateBody(updateCreditCardSchema), controller.update);

  /**
   * @openapi
   * /api/credit-cards/{id}:
   *   delete:
   *     tags: [Credit Cards]
   *     summary: Eliminar una tarjeta de crédito propia del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: string, format: uuid }
   *     responses:
   *       204:
   *         description: Tarjeta eliminada
   *       401:
   *         description: Access token faltante, inválido o expirado
   *       404:
   *         description: id no existe o no pertenece al usuario autenticado
   */
  router.delete('/:id', controller.remove);

  /**
   * @openapi
   * /api/credit-cards/installments:
   *   get:
   *     tags: [Credit Cards]
   *     summary: Months-without-interest purchases of all the user's cards
   *     description: available is false until migration 043 has run.
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: "{ available, purchases: [{ id, cardId, name, totalAmount, months, paidCount, nextNumber, nextAmount, nextDueDate, remainingMonths, remainingAmount }] }"
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.get('/installments', controller.listInstallments);

  /**
   * @openapi
   * /api/credit-cards/{id}/installments:
   *   post:
   *     tags: [Credit Cards]
   *     summary: Register a purchase in N interest-free months on a card
   *     description: Unless alreadyInBalance, what is left to pay is added to the card's amountOwed.
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: string, format: uuid }
   *       - in: header
   *         name: Idempotency-Key
   *         required: false
   *         schema: { type: string }
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [name, totalAmount, months, purchaseDate]
   *             properties:
   *               name: { type: string, maxLength: 150 }
   *               totalAmount: { type: number, exclusiveMinimum: 0 }
   *               months: { type: integer, minimum: 2, maximum: 60 }
   *               purchaseDate: { type: string, format: date }
   *               paidInstallments: { type: integer, minimum: 0, default: 0 }
   *               alreadyInBalance: { type: boolean, default: false }
   *     responses:
   *       201:
   *         description: Purchase registered
   *       400:
   *         description: Invalid body, balance too low for alreadyInBalance, or migration 043 missing
   *       404:
   *         description: The card does not exist or is not the user's
   */
  router.post(
    '/:id/installments',
    idempotency(idempotencyRepository, CREATE_INSTALLMENT_ROUTE),
    validateBody(createCardInstallmentSchema),
    controller.createInstallment,
  );

  /**
   * @openapi
   * /api/credit-cards/installments/{purchaseId}/pay:
   *   post:
   *     tags: [Credit Cards]
   *     summary: Mark the next installment as paid, once
   *     description: With adjustBalances the amount leaves the wallet and the card balance in one transaction.
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: purchaseId
   *         required: true
   *         schema: { type: string, format: uuid }
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [number]
   *             properties:
   *               number: { type: integer, minimum: 1 }
   *               adjustBalances: { type: boolean, default: true }
   *     responses:
   *       200:
   *         description: "{ alreadyPaid: boolean }"
   *       400:
   *         description: Not the next installment
   *       404:
   *         description: The purchase does not exist or is not the user's
   */
  router.post('/installments/:purchaseId/pay', validateBody(payCardInstallmentSchema), controller.payInstallment);

  /**
   * @openapi
   * /api/credit-cards/installments/{purchaseId}:
   *   delete:
   *     tags: [Credit Cards]
   *     summary: Delete a months-without-interest purchase
   *     description: If registering it raised the card balance, what is still unpaid is taken back.
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: purchaseId
   *         required: true
   *         schema: { type: string, format: uuid }
   *     responses:
   *       204:
   *         description: Deleted
   *       404:
   *         description: The purchase does not exist or is not the user's
   */
  router.delete('/installments/:purchaseId', controller.removeInstallment);

  return router;
}
