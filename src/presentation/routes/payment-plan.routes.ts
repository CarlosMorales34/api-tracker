import { Router, RequestHandler } from 'express';
import { PaymentPlanController } from '../controllers/payment-plan.controller';
import { validateBody } from '../middlewares/validate.middleware';
import {
  correctScheduledPaymentSchema,
  payScheduledSchema,
  undoScheduledPaymentSchema,
} from '../validators/payment-plan.validators';

export function paymentPlanRoutes(controller: PaymentPlanController, authenticateMiddleware: RequestHandler): Router {
  const router = Router();
  router.use(authenticateMiddleware);

  /**
   * @openapi
   * /api/payment-plan:
   *   get:
   *     tags: [Finance]
   *     summary: Pagos del período actual y de los próximos cobros
   *     security: [{ bearerAuth: [] }]
   *     responses:
   *       200:
   *         description: OK
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.get('/', controller.get);

  /**
   * @openapi
   * /api/payment-plan/payments:
   *   post:
   *     tags: [Finance]
   *     summary: Marca un pago como pagado (descuenta la cartera) u omitido
   *     security: [{ bearerAuth: [] }]
   *     responses:
   *       204:
   *         description: OK
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.post('/payments', validateBody(payScheduledSchema), controller.pay);

  /**
   * @openapi
   * /api/payment-plan/payments:
   *   patch:
   *     tags: [Finance]
   *     summary: Corrige el monto realmente pagado
   *     security: [{ bearerAuth: [] }]
   *     responses:
   *       204:
   *         description: OK
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.patch('/payments', validateBody(correctScheduledPaymentSchema), controller.correct);

  /**
   * @openapi
   * /api/payment-plan/payments/undo:
   *   post:
   *     tags: [Finance]
   *     summary: Desmarca un pago y regresa el dinero a la cartera
   *     security: [{ bearerAuth: [] }]
   *     responses:
   *       204:
   *         description: OK
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.post('/payments/undo', validateBody(undoScheduledPaymentSchema), controller.undo);

  return router;
}
