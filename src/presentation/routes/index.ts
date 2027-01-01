import { Router, RequestHandler } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { MetricController } from '../controllers/metric.controller';
import { MetricEntryController } from '../controllers/metric-entry.controller';
import { ActivityCategoryController } from '../controllers/activity-category.controller';
import { ActivityController } from '../controllers/activity.controller';
import { FixedRoutineController } from '../controllers/fixed-routine.controller';
import { ActivityLogController } from '../controllers/activity-log.controller';
import { FinanceController } from '../controllers/finance.controller';
import { ExpensesController } from '../controllers/expenses.controller';
import { WeightController } from '../controllers/weight.controller';
import { WeeklyLogController } from '../controllers/weekly-log.controller';
import { HomeController } from '../controllers/home.controller';
import { AnalyticsController } from '../controllers/analytics.controller';
import { CreditCardController } from '../controllers/credit-card.controller';
import { WorkoutController } from '../controllers/workout.controller';
import { WorkoutRoutineController } from '../controllers/workout-routine.controller';
import { ExerciseCatalogController } from '../controllers/exercise-catalog.controller';
import { exerciseCatalogRoutes } from './exercise-catalog.routes';
import { UserController } from '../controllers/user.controller';
import { BodyProgressController } from '../controllers/body-progress.controller';
import { ActivitySuggestionController } from '../controllers/activity-suggestion.controller';
import { IdempotencyRepository } from '../../domain/repositories/idempotency.repository';
import { authRateLimiter } from '../middlewares/rate-limiters.middleware';
import { authRoutes } from './auth.routes';
import { metricRoutes } from './metric.routes';
import { metricEntryRoutes } from './metric-entry.routes';
import { activityCategoryRoutes } from './activity-category.routes';
import { activityRoutes } from './activity.routes';
import { activityTimerRoutes } from './activity-timer.routes';
import { paymentPlanRoutes } from './payment-plan.routes';
import { PaymentPlanController } from '../controllers/payment-plan.controller';
import { ActivityTimerController } from '../controllers/activity-timer.controller';
import { fixedRoutineRoutes } from './fixed-routine.routes';
import { activityLogRoutes } from './activity-log.routes';
import { financeRoutes } from './finance.routes';
import { financeDebtRoutes } from './finance-debt.routes';
import { FinanceDebtController } from '../controllers/finance-debt.controller';
import { expensesRoutes } from './expenses.routes';
import { weightRoutes } from './weight.routes';
import { weeklyLogRoutes } from './weekly-log.routes';
import { homeRoutes } from './home.routes';
import { analyticsRoutes } from './analytics.routes';
import { creditCardRoutes } from './credit-card.routes';
import { workoutRoutes } from './workout.routes';
import { workoutRoutineRoutes } from './workout-routine.routes';
import { userRoutes } from './user.routes';
import { bodyGoalRoutes, bodyMeasurementRoutes } from './body-progress.routes';
import { activitySuggestionRoutes } from './activity-suggestion.routes';

export interface ApiRoutesDeps {
  authController: AuthController;
  userController: UserController;
  bodyProgressController: BodyProgressController;
  metricController: MetricController;
  metricEntryController: MetricEntryController;
  activityCategoryController: ActivityCategoryController;
  activityController: ActivityController;
  activityTimerController: ActivityTimerController;
  paymentPlanController: PaymentPlanController;
  activitySuggestionController: ActivitySuggestionController;
  fixedRoutineController: FixedRoutineController;
  activityLogController: ActivityLogController;
  financeController: FinanceController;
  financeDebtController: FinanceDebtController;
  expensesController: ExpensesController;
  weightController: WeightController;
  weeklyLogController: WeeklyLogController;
  homeController: HomeController;
  analyticsController: AnalyticsController;
  creditCardController: CreditCardController;
  workoutController: WorkoutController;
  workoutRoutineController: WorkoutRoutineController;
  exerciseCatalogController: ExerciseCatalogController;
  authenticateMiddleware: RequestHandler;
  idempotencyRepository: IdempotencyRepository;
}

export function apiRoutes(deps: ApiRoutesDeps): Router {
  const router = Router();

  router.use('/auth', authRateLimiter, authRoutes(deps.authController, deps.idempotencyRepository));
  router.use('/users', userRoutes(deps.userController, deps.authenticateMiddleware));
  router.use(
    '/body-measurements',
    bodyMeasurementRoutes(deps.bodyProgressController, deps.authenticateMiddleware, deps.idempotencyRepository),
  );
  router.use(
    '/body-goals',
    bodyGoalRoutes(deps.bodyProgressController, deps.authenticateMiddleware, deps.idempotencyRepository),
  );
  router.use('/metrics', metricRoutes(deps.metricController, deps.authenticateMiddleware, deps.idempotencyRepository));
  router.use(
    '/metric-entries',
    metricEntryRoutes(deps.metricEntryController, deps.authenticateMiddleware, deps.idempotencyRepository),
  );
  router.use(
    '/activity-categories',
    activityCategoryRoutes(deps.activityCategoryController, deps.authenticateMiddleware, deps.idempotencyRepository),
  );
  router.use(
    '/activities',
    activityRoutes(deps.activityController, deps.authenticateMiddleware, deps.idempotencyRepository),
  );
  router.use(
    '/fixed-routines',
    fixedRoutineRoutes(deps.fixedRoutineController, deps.authenticateMiddleware, deps.idempotencyRepository),
  );
  router.use('/payment-plan', paymentPlanRoutes(deps.paymentPlanController, deps.authenticateMiddleware));
  router.use('/activity-logs', activityLogRoutes(deps.activityLogController, deps.authenticateMiddleware));
  router.use('/activity-timer', activityTimerRoutes(deps.activityTimerController, deps.authenticateMiddleware));
  router.use(
    '/activity-suggestions',
    activitySuggestionRoutes(deps.activitySuggestionController, deps.authenticateMiddleware),
  );
  router.use(
    '/finance/debts',
    financeDebtRoutes(deps.financeDebtController, deps.authenticateMiddleware, deps.idempotencyRepository),
  );
  router.use(
    '/finance',
    financeRoutes(deps.financeController, deps.authenticateMiddleware, deps.idempotencyRepository),
  );
  router.use(
    '/expenses',
    expensesRoutes(deps.expensesController, deps.authenticateMiddleware, deps.idempotencyRepository),
  );
  router.use('/weight', weightRoutes(deps.weightController, deps.authenticateMiddleware));
  router.use(
    '/weekly-log',
    weeklyLogRoutes(deps.weeklyLogController, deps.authenticateMiddleware, deps.idempotencyRepository),
  );
  router.use('/home', homeRoutes(deps.homeController, deps.authenticateMiddleware));
  router.use('/analytics', analyticsRoutes(deps.analyticsController, deps.authenticateMiddleware));
  router.use(
    '/credit-cards',
    creditCardRoutes(deps.creditCardController, deps.authenticateMiddleware, deps.idempotencyRepository),
  );
  router.use('/workouts', workoutRoutes(deps.workoutController, deps.authenticateMiddleware));
  router.use('/workout-routines', workoutRoutineRoutes(deps.workoutRoutineController, deps.authenticateMiddleware));
  router.use('/exercise-catalog', exerciseCatalogRoutes(deps.exerciseCatalogController, deps.authenticateMiddleware));

  return router;
}
