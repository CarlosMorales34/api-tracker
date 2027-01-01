import express, { Express } from 'express';
import { Pool } from 'mysql2/promise';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import timeout from 'connect-timeout';
import swaggerUi from 'swagger-ui-express';
import { apiRoutes } from '../../../presentation/routes';
import { AuthController } from '../../../presentation/controllers/auth.controller';
import { UserController } from '../../../presentation/controllers/user.controller';
import { BodyProgressController } from '../../../presentation/controllers/body-progress.controller';
import { MetricController } from '../../../presentation/controllers/metric.controller';
import { MetricEntryController } from '../../../presentation/controllers/metric-entry.controller';
import { ActivityCategoryController } from '../../../presentation/controllers/activity-category.controller';
import { ActivityController } from '../../../presentation/controllers/activity.controller';
import { ActivitySuggestionController } from '../../../presentation/controllers/activity-suggestion.controller';
import { FixedRoutineController } from '../../../presentation/controllers/fixed-routine.controller';
import { ActivityLogController } from '../../../presentation/controllers/activity-log.controller';
import { FinanceController } from '../../../presentation/controllers/finance.controller';
import { ExpensesController } from '../../../presentation/controllers/expenses.controller';
import { CreditCardController } from '../../../presentation/controllers/credit-card.controller';
import { WeightController } from '../../../presentation/controllers/weight.controller';
import { WorkoutController } from '../../../presentation/controllers/workout.controller';
import { WorkoutRoutineController } from '../../../presentation/controllers/workout-routine.controller';
import { ExerciseCatalogController } from '../../../presentation/controllers/exercise-catalog.controller';
import { ManageExerciseCatalogUseCase } from '../../../application/use-cases/workout/manage-exercise-catalog.use-case';
import { MysqlExerciseCatalogRepository } from '../../database/mysql/repositories/mysql-exercise-catalog.repository';
import { WeeklyLogController } from '../../../presentation/controllers/weekly-log.controller';
import { HomeController } from '../../../presentation/controllers/home.controller';
import { AnalyticsController } from '../../../presentation/controllers/analytics.controller';
import { errorHandler } from '../../../presentation/middlewares/error-handler.middleware';
import { authenticate } from '../../../presentation/middlewares/authenticate.middleware';
import { globalRateLimiter } from '../../../presentation/middlewares/rate-limiters.middleware';
import { MysqlMetricRepository } from '../../database/mysql/repositories/mysql-metric.repository';
import { MysqlMetricEntryRepository } from '../../database/mysql/repositories/mysql-metric-entry.repository';
import { MysqlUserRepository } from '../../database/mysql/repositories/mysql-user.repository';
import { MysqlUserModuleSettingsRepository } from '../../database/mysql/repositories/mysql-user-module-settings.repository';
import { MysqlBodyMeasurementRepository } from '../../database/mysql/repositories/mysql-body-measurement.repository';
import { MysqlBodyGoalRepository } from '../../database/mysql/repositories/mysql-body-goal.repository';
import { MysqlIdempotencyRepository } from '../../database/mysql/repositories/mysql-idempotency.repository';
import { MysqlActivityCategoryRepository } from '../../database/mysql/repositories/mysql-activity-category.repository';
import { MysqlActivityRepository } from '../../database/mysql/repositories/mysql-activity.repository';
import { MysqlFixedRoutineRepository } from '../../database/mysql/repositories/mysql-fixed-routine.repository';
import { MysqlRoutineLogRepository } from '../../database/mysql/repositories/mysql-routine-log.repository';
import { MysqlActivityLogRepository } from '../../database/mysql/repositories/mysql-activity-log.repository';
import { MysqlActivityGoalRepository } from '../../database/mysql/repositories/mysql-activity-goal.repository';
import { ListActivityGoalsUseCase } from '../../../application/use-cases/activity-goal/list-activity-goals.use-case';
import { PutActivityGoalUseCase } from '../../../application/use-cases/activity-goal/put-activity-goal.use-case';
import { MysqlActivitySuggestionRepository } from '../../database/mysql/repositories/mysql-activity-suggestion.repository';
import { MysqlSuggestionFeedbackRepository } from '../../database/mysql/repositories/mysql-suggestion-feedback.repository';
import { MysqlUserSuggestionSettingsRepository } from '../../database/mysql/repositories/mysql-user-suggestion-settings.repository';
import { MysqlMoneyEntryRepository } from '../../database/mysql/repositories/mysql-money-entry.repository';
import { MysqlFinanceSettingsRepository } from '../../database/mysql/repositories/mysql-finance-settings.repository';
import { MysqlFinanceDebtPaymentRepository } from '../../database/mysql/repositories/mysql-finance-debt-payment.repository';
import { MysqlFinanceSavingsRepository } from '../../database/mysql/repositories/mysql-finance-savings.repository';
import { MysqlFinanceAnnualIncomeRepository } from '../../database/mysql/repositories/mysql-finance-annual-income.repository';
import { GetPaymentPlanUseCase } from '../../../application/use-cases/finance/get-payment-plan.use-case';
import { RecordScheduledPaymentUseCase } from '../../../application/use-cases/finance/record-scheduled-payment.use-case';
import { PaymentPlanController } from '../../../presentation/controllers/payment-plan.controller';
import { MysqlActivityTimerRepository } from '../../database/mysql/repositories/mysql-activity-timer.repository';
import { ActivityTimerUseCase } from '../../../application/use-cases/activity-timer/activity-timer.use-case';
import { ActivityTimerController } from '../../../presentation/controllers/activity-timer.controller';
import { MysqlDailyExpenseRepository } from '../../database/mysql/repositories/mysql-daily-expense.repository';
import { MysqlFixedMonthlyExpenseRepository } from '../../database/mysql/repositories/mysql-fixed-monthly-expense.repository';
import { MysqlFixedExpenseChargeRepository } from '../../database/mysql/repositories/mysql-fixed-expense-charge.repository';
import { MysqlCreditCardRepository } from '../../database/mysql/repositories/mysql-credit-card.repository';
import { MysqlCardInstallmentRepository } from '../../database/mysql/repositories/mysql-card-installment.repository';
import { ListCardInstallmentsUseCase } from '../../../application/use-cases/credit-card/list-card-installments.use-case';
import { CreateCardInstallmentUseCase } from '../../../application/use-cases/credit-card/create-card-installment.use-case';
import { PayCardInstallmentUseCase } from '../../../application/use-cases/credit-card/pay-card-installment.use-case';
import { DeleteCardInstallmentUseCase } from '../../../application/use-cases/credit-card/delete-card-installment.use-case';
import { DismissExpectedIncomeUseCase } from '../../../application/use-cases/finance/dismiss-expected-income.use-case';
import { AtomicChargeDueFixedExpensesUseCase } from '../../../application/use-cases/finance/charge-due-fixed-expenses-atomic.use-case';
import { MysqlWeightEntryRepository } from '../../database/mysql/repositories/mysql-weight-entry.repository';
import { MysqlWeightSettingsRepository } from '../../database/mysql/repositories/mysql-weight-settings.repository';
import { MysqlAnnualCounterRepository } from '../../database/mysql/repositories/mysql-annual-counter.repository';
import { MysqlWeekNoteRepository } from '../../database/mysql/repositories/mysql-week-note.repository';
import { MysqlDailyFeedbackRepository } from '../../database/mysql/repositories/mysql-daily-feedback.repository';
import { MysqlProductivitySettingsRepository } from '../../database/mysql/repositories/mysql-productivity-settings.repository';
import { MysqlWorkoutRepository } from '../../database/mysql/repositories/mysql-workout.repository';
import { MysqlWorkoutRoutineRepository } from '../../database/mysql/repositories/mysql-workout-routine.repository';
import { MysqlPersonalAnalyticsRepository } from '../../database/mysql/repositories/mysql-personal-analytics.repository';
import { CreateMetricUseCase } from '../../../application/use-cases/metric/create-metric.use-case';
import { ListMetricsUseCase } from '../../../application/use-cases/metric/list-metrics.use-case';
import { LogMetricEntryUseCase } from '../../../application/use-cases/metric-entry/log-metric-entry.use-case';
import { GetMetricHistoryUseCase } from '../../../application/use-cases/metric-entry/get-metric-history.use-case';
import { CreateActivityCategoryUseCase } from '../../../application/use-cases/activity-category/create-activity-category.use-case';
import { ListActivityCategoriesUseCase } from '../../../application/use-cases/activity-category/list-activity-categories.use-case';
import { ReorderActivityCategoriesUseCase } from '../../../application/use-cases/activity-category/reorder-activity-categories.use-case';
import { DeleteActivityCategoryUseCase } from '../../../application/use-cases/activity-category/delete-activity-category.use-case';
import { CreateActivityUseCase } from '../../../application/use-cases/activity/create-activity.use-case';
import { ListActivitiesUseCase } from '../../../application/use-cases/activity/list-activities.use-case';
import { ListActivitiesForDateUseCase } from '../../../application/use-cases/activity/list-activities-for-date.use-case';
import { ReorderActivitiesUseCase } from '../../../application/use-cases/activity/reorder-activities.use-case';
import { DeleteActivityUseCase } from '../../../application/use-cases/activity/delete-activity.use-case';
import { GetDailyFeedbackUseCase } from '../../../application/use-cases/activity/get-daily-feedback.use-case';
import { GetDailyProductivityUseCase } from '../../../application/use-cases/activity-log/get-daily-productivity.use-case';
import { PutDailyFeedbackUseCase } from '../../../application/use-cases/activity/put-daily-feedback.use-case';
import { PutActivityLogUseCase } from '../../../application/use-cases/activity-log/put-activity-log.use-case';
import { CreateFixedRoutineUseCase } from '../../../application/use-cases/fixed-routine/create-fixed-routine.use-case';
import { ListFixedRoutinesUseCase } from '../../../application/use-cases/fixed-routine/list-fixed-routines.use-case';
import { ListFixedRoutinesForDateUseCase } from '../../../application/use-cases/fixed-routine/list-fixed-routines-for-date.use-case';
import { DeleteFixedRoutineUseCase } from '../../../application/use-cases/fixed-routine/delete-fixed-routine.use-case';
import { PutRoutineLogUseCase } from '../../../application/use-cases/fixed-routine/put-routine-log.use-case';
import { UpdateFixedRoutineUseCase } from '../../../application/use-cases/fixed-routine/update-fixed-routine.use-case';
import { ListActivityLogsUseCase } from '../../../application/use-cases/activity-log/list-activity-logs.use-case';
import { GetFinanceSettingsUseCase } from '../../../application/use-cases/finance/get-finance-settings.use-case';
import { UpdateFinanceSettingsUseCase } from '../../../application/use-cases/finance/update-finance-settings.use-case';
import { GetFinanceWeekSummaryUseCase } from '../../../application/use-cases/finance/get-finance-week-summary.use-case';
import { CreateMoneyEntryUseCase } from '../../../application/use-cases/finance/create-money-entry.use-case';
import { UpdateMoneyEntryUseCase } from '../../../application/use-cases/finance/update-money-entry.use-case';
import { DeleteMoneyEntryUseCase } from '../../../application/use-cases/finance/delete-money-entry.use-case';
import { DebtsUseCase } from '../../../application/use-cases/finance/debts/debts.use-case';
import { DebtRecordsUseCase } from '../../../application/use-cases/finance/debts/debt-records.use-case';
import { MysqlFinanceDebtRepository } from '../../database/mysql/repositories/mysql-finance-debt.repository';
import { FinanceDebtController } from '../../../presentation/controllers/finance-debt.controller';
import { CreateSavingsEntryUseCase } from '../../../application/use-cases/finance/create-savings-entry.use-case';
import { ListFinanceAnnualIncomeUseCase } from '../../../application/use-cases/finance/list-finance-annual-income.use-case';
import { UpsertFinanceAnnualIncomeUseCase } from '../../../application/use-cases/finance/upsert-finance-annual-income.use-case';
import { DeleteFinanceAnnualIncomeUseCase } from '../../../application/use-cases/finance/delete-finance-annual-income.use-case';
import { ListRecentExpenseConceptsUseCase } from '../../../application/use-cases/expenses/list-recent-expense-concepts.use-case';
import { ListDailyExpensesUseCase } from '../../../application/use-cases/expenses/list-daily-expenses.use-case';
import { CreateDailyExpenseUseCase } from '../../../application/use-cases/expenses/create-daily-expense.use-case';
import { UpdateDailyExpenseUseCase } from '../../../application/use-cases/expenses/update-daily-expense.use-case';
import { DeleteDailyExpenseUseCase } from '../../../application/use-cases/expenses/delete-daily-expense.use-case';
import { ListFixedExpensesUseCase } from '../../../application/use-cases/expenses/list-fixed-expenses.use-case';
import { CreateFixedExpenseUseCase } from '../../../application/use-cases/expenses/create-fixed-expense.use-case';
import { UpdateFixedExpenseUseCase } from '../../../application/use-cases/expenses/update-fixed-expense.use-case';
import { DeleteFixedExpenseUseCase } from '../../../application/use-cases/expenses/delete-fixed-expense.use-case';
import { GetExpensesSummaryUseCase } from '../../../application/use-cases/expenses/get-expenses-summary.use-case';
import { CreateExpenseCategoryUseCase } from '../../../application/use-cases/expenses/create-expense-category.use-case';
import { DeleteExpenseCategoryUseCase } from '../../../application/use-cases/expenses/delete-expense-category.use-case';
import { GetMonthlyTrendUseCase } from '../../../application/use-cases/expenses/get-monthly-trend.use-case';
import { GetSpendingByCategoryUseCase } from '../../../application/use-cases/expenses/get-spending-by-category.use-case';
import { ListExpenseCategoriesUseCase } from '../../../application/use-cases/expenses/list-expense-categories.use-case';
import { RenameExpenseCategoryUseCase } from '../../../application/use-cases/expenses/rename-expense-category.use-case';
import { ExpenseCategoriesController } from '../../../presentation/controllers/expenses-categories.controller';
import { MysqlExpenseCategoryRepository } from '../../database/mysql/repositories/mysql-expense-category.repository';
import { CreateCreditCardUseCase } from '../../../application/use-cases/credit-card/create-credit-card.use-case';
import { ListCreditCardsUseCase } from '../../../application/use-cases/credit-card/list-credit-cards.use-case';
import { UpdateCreditCardUseCase } from '../../../application/use-cases/credit-card/update-credit-card.use-case';
import { DeleteCreditCardUseCase } from '../../../application/use-cases/credit-card/delete-credit-card.use-case';
import { ReconcileWalletUseCase } from '../../../application/use-cases/finance/reconcile-wallet.use-case';
import { GetMonthlyBudgetUseCase } from '../../../application/use-cases/finance/get-monthly-budget.use-case';
import { UpdateMonthlyBudgetUseCase } from '../../../application/use-cases/finance/update-monthly-budget.use-case';
import { GetSavingsSummaryUseCase } from '../../../application/use-cases/finance/get-savings-summary.use-case';
import { GetFinanceOutlookUseCase } from '../../../application/use-cases/finance/get-finance-outlook.use-case';
import { ConfirmExpectedIncomeUseCase } from '../../../application/use-cases/finance/confirm-expected-income.use-case';
import { MysqlFinanceIncomeConfirmationRepository } from '../../database/mysql/repositories/mysql-finance-income-confirmation.repository';
import { MysqlMonthlyBudgetRepository } from '../../database/mysql/repositories/mysql-monthly-budget.repository';
import { GetWeightYearUseCase } from '../../../application/use-cases/weight/get-weight-year.use-case';
import { PutWeightMonthUseCase } from '../../../application/use-cases/weight/put-weight-month.use-case';
import { PutWeightMonthNoteUseCase } from '../../../application/use-cases/weight/put-weight-month-note.use-case';
import { GetWeightSettingsUseCase } from '../../../application/use-cases/weight/get-weight-settings.use-case';
import { PutWeightSettingsUseCase } from '../../../application/use-cases/weight/put-weight-settings.use-case';
import { GetWeightYearlyExtremesUseCase } from '../../../application/use-cases/weight/get-weight-yearly-extremes.use-case';
import { GetWeeklyLogYearUseCase } from '../../../application/use-cases/weekly-log/get-weekly-log-year.use-case';
import { GetWeeklyLogWeekUseCase } from '../../../application/use-cases/weekly-log/get-weekly-log-week.use-case';
import { GetWeeklyTrendUseCase } from '../../../application/use-cases/weekly-log/get-weekly-trend.use-case';
import { GetHomeSummaryUseCase } from '../../../application/use-cases/home/get-home-summary.use-case';
import { GetPersonalAnalyticsSummaryUseCase } from '../../../application/use-cases/analytics/get-personal-analytics-summary.use-case';
import { GetMoneyAnalyticsUseCase } from '../../../application/use-cases/analytics/get-money-analytics.use-case';
import { CreateWorkoutUseCase } from '../../../application/use-cases/workout/create-workout.use-case';
import { UpdateWorkoutUseCase } from '../../../application/use-cases/workout/update-workout.use-case';
import { CreateWorkoutRoutineUseCase } from '../../../application/use-cases/workout-routine/create-workout-routine.use-case';
import { UpdateWorkoutRoutineUseCase } from '../../../application/use-cases/workout-routine/update-workout-routine.use-case';
import { ListWorkoutRoutinesUseCase } from '../../../application/use-cases/workout-routine/list-workout-routines.use-case';
import { DeleteWorkoutRoutineUseCase } from '../../../application/use-cases/workout-routine/delete-workout-routine.use-case';
import { ListWorkoutsForWeekUseCase } from '../../../application/use-cases/workout/list-workouts-for-week.use-case';
import { DeleteWorkoutUseCase } from '../../../application/use-cases/workout/delete-workout.use-case';
import { GetWorkoutPerformanceUseCase } from '../../../application/use-cases/workout/get-workout-performance.use-case';
import { GetTrainingStreakUseCase } from '../../../application/use-cases/workout/get-training-streak.use-case';
import { GetTrainingSettingsUseCase } from '../../../application/use-cases/workout/get-training-settings.use-case';
import { UpdateTrainingSettingsUseCase } from '../../../application/use-cases/workout/update-training-settings.use-case';
import { GetLastExercisePerformanceUseCase } from '../../../application/use-cases/workout/get-last-exercise-performance.use-case';
import { GetExerciseRecordsUseCase } from '../../../application/use-cases/workout/get-exercise-records.use-case';
import { MysqlUserTrainingSettingsRepository } from '../../database/mysql/repositories/mysql-user-training-settings.repository';
import { PutWeekNotesUseCase } from '../../../application/use-cases/weekly-log/put-week-notes.use-case';
import { ListAnnualCountersUseCase } from '../../../application/use-cases/weekly-log/list-annual-counters.use-case';
import { CreateAnnualCounterUseCase } from '../../../application/use-cases/weekly-log/create-annual-counter.use-case';
import { DeleteAnnualCounterUseCase } from '../../../application/use-cases/weekly-log/delete-annual-counter.use-case';
import { RegisterUserUseCase } from '../../../application/use-cases/auth/register-user.use-case';
import { GetUserModuleSettingsUseCase } from '../../../application/use-cases/user/get-user-module-settings.use-case';
import { UpdateUserModuleSettingsUseCase } from '../../../application/use-cases/user/update-user-module-settings.use-case';
import { CreateBodyMeasurementUseCase } from '../../../application/use-cases/body-progress/create-body-measurement.use-case';
import { UpdateBodyMeasurementUseCase } from '../../../application/use-cases/body-progress/update-body-measurement.use-case';
import { DeleteBodyMeasurementUseCase } from '../../../application/use-cases/body-progress/delete-body-measurement.use-case';
import { ListBodyMeasurementsUseCase } from '../../../application/use-cases/body-progress/list-body-measurements.use-case';
import { GetBodyProgressSummaryUseCase } from '../../../application/use-cases/body-progress/get-body-progress-summary.use-case';
import { SetBodyGoalUseCase } from '../../../application/use-cases/body-progress/set-body-goal.use-case';
import { GetBodyGoalHistoryUseCase } from '../../../application/use-cases/body-progress/get-body-goal-history.use-case';
import { DetectActivityPatternsUseCase } from '../../../application/use-cases/activity-suggestion/detect-activity-patterns.use-case';
import { DetectRoutinePatternsUseCase } from '../../../application/use-cases/activity-suggestion/detect-routine-patterns.use-case';
import { GenerateSuggestionsUseCase } from '../../../application/use-cases/activity-suggestion/generate-suggestions.use-case';
import { ListSuggestionsUseCase } from '../../../application/use-cases/activity-suggestion/list-suggestions.use-case';
import { AcceptSuggestionUseCase } from '../../../application/use-cases/activity-suggestion/accept-suggestion.use-case';
import { DismissSuggestionUseCase } from '../../../application/use-cases/activity-suggestion/dismiss-suggestion.use-case';
import { ClearSuggestionHistoryUseCase } from '../../../application/use-cases/activity-suggestion/clear-suggestion-history.use-case';
import { GetSuggestionSettingsUseCase } from '../../../application/use-cases/activity-suggestion/get-suggestion-settings.use-case';
import { UpdateSuggestionSettingsUseCase } from '../../../application/use-cases/activity-suggestion/update-suggestion-settings.use-case';
import { LoginUserUseCase } from '../../../application/use-cases/auth/login-user.use-case';
import { LoginWithGoogleUseCase } from '../../../application/use-cases/auth/login-with-google.use-case';
import { RefreshAccessTokenUseCase } from '../../../application/use-cases/auth/refresh-access-token.use-case';
import { BcryptPasswordHasher } from '../../security/bcrypt-password-hasher.service';
import { JwtTokenService } from '../../security/jwt-token.service';
import { env } from '../../config/env';
import { dataTransferRoutes } from '../../../presentation/routes/data-transfer.routes';
import { DataTransferController } from '../../../presentation/controllers/data-transfer.controller';
import { ExportUserDataUseCase } from '../../../application/use-cases/data-transfer/export-user-data.use-case';
import { ImportUserDataUseCase } from '../../../application/use-cases/data-transfer/import-user-data.use-case';
import { MysqlDataTransferRepository } from '../../database/mysql/repositories/mysql-data-transfer.repository';
import { swaggerSpec } from './swagger';

const REQUEST_TIMEOUT = '10s';

// Express 5 forwards rejected promises from async handlers to errorHandler automatically.
export function createServer(pool: Pool): Express {
  // --- Repositories (infrastructure implementations of domain contracts) ---
  const metricRepository = new MysqlMetricRepository(pool);
  const metricEntryRepository = new MysqlMetricEntryRepository(pool);
  const userRepository = new MysqlUserRepository(pool);
  const idempotencyRepository = new MysqlIdempotencyRepository(pool);
  const activityCategoryRepository = new MysqlActivityCategoryRepository(pool);
  const activityRepository = new MysqlActivityRepository(pool);
  const fixedRoutineRepository = new MysqlFixedRoutineRepository(pool);
  const routineLogRepository = new MysqlRoutineLogRepository(pool);
  const activityLogRepository = new MysqlActivityLogRepository(pool);
  const activityGoalRepository = new MysqlActivityGoalRepository(pool);
  const moneyEntryRepository = new MysqlMoneyEntryRepository(pool);
  const financeSettingsRepository = new MysqlFinanceSettingsRepository(pool);
  const financeDebtPaymentRepository = new MysqlFinanceDebtPaymentRepository(pool);
  const financeSavingsRepository = new MysqlFinanceSavingsRepository(pool);
  const financeAnnualIncomeRepository = new MysqlFinanceAnnualIncomeRepository(pool);
  const dailyExpenseRepository = new MysqlDailyExpenseRepository(pool);
  const fixedMonthlyExpenseRepository = new MysqlFixedMonthlyExpenseRepository(pool);
  const fixedExpenseChargeRepository = new MysqlFixedExpenseChargeRepository(pool);
  const creditCardRepository = new MysqlCreditCardRepository(pool);
  const cardInstallmentRepository = new MysqlCardInstallmentRepository(pool);
  const monthlyBudgetRepository = new MysqlMonthlyBudgetRepository(pool);
  const weightEntryRepository = new MysqlWeightEntryRepository(pool);
  const weightSettingsRepository = new MysqlWeightSettingsRepository(pool);
  const annualCounterRepository = new MysqlAnnualCounterRepository(pool);
  const weekNoteRepository = new MysqlWeekNoteRepository(pool);
  const dailyFeedbackRepository = new MysqlDailyFeedbackRepository(pool);
  const productivitySettingsRepository = new MysqlProductivitySettingsRepository(pool);
  const workoutRepository = new MysqlWorkoutRepository(pool);
  const userTrainingSettingsRepository = new MysqlUserTrainingSettingsRepository(pool);
  const workoutRoutineRepository = new MysqlWorkoutRoutineRepository(pool);
  const userModuleSettingsRepository = new MysqlUserModuleSettingsRepository(pool);
  const bodyMeasurementRepository = new MysqlBodyMeasurementRepository(pool);
  const bodyGoalRepository = new MysqlBodyGoalRepository(pool);
  const personalAnalyticsRepository = new MysqlPersonalAnalyticsRepository(pool);
  const activitySuggestionRepository = new MysqlActivitySuggestionRepository(pool);
  const suggestionFeedbackRepository = new MysqlSuggestionFeedbackRepository(pool);
  const userSuggestionSettingsRepository = new MysqlUserSuggestionSettingsRepository(pool);

  // --- Security services ---
  const passwordHasher = new BcryptPasswordHasher();
  const tokenService = new JwtTokenService(env.jwt.secret, env.jwt.expiresIn, env.jwt.refreshExpiresIn);

  // --- Use cases ---
  const registerUserUseCase = new RegisterUserUseCase(
    userRepository,
    passwordHasher,
    tokenService,
    userModuleSettingsRepository,
  );
  const loginUserUseCase = new LoginUserUseCase(userRepository, passwordHasher, tokenService);
  const loginWithGoogleUseCase = new LoginWithGoogleUseCase(
    userRepository,
    tokenService,
    env.google.clientId,
    userModuleSettingsRepository,
  );
  const refreshAccessTokenUseCase = new RefreshAccessTokenUseCase(tokenService);
  const getUserModuleSettingsUseCase = new GetUserModuleSettingsUseCase(userModuleSettingsRepository);
  const updateUserModuleSettingsUseCase = new UpdateUserModuleSettingsUseCase(userModuleSettingsRepository);

  const createBodyMeasurementUseCase = new CreateBodyMeasurementUseCase(bodyMeasurementRepository);
  const updateBodyMeasurementUseCase = new UpdateBodyMeasurementUseCase(bodyMeasurementRepository);
  const deleteBodyMeasurementUseCase = new DeleteBodyMeasurementUseCase(bodyMeasurementRepository);
  const listBodyMeasurementsUseCase = new ListBodyMeasurementsUseCase(bodyMeasurementRepository);
  const getBodyProgressSummaryUseCase = new GetBodyProgressSummaryUseCase(bodyMeasurementRepository, bodyGoalRepository);
  const setBodyGoalUseCase = new SetBodyGoalUseCase(bodyGoalRepository);
  const getBodyGoalHistoryUseCase = new GetBodyGoalHistoryUseCase(bodyGoalRepository);

  const createMetricUseCase = new CreateMetricUseCase(metricRepository);
  const listMetricsUseCase = new ListMetricsUseCase(metricRepository);
  const logMetricEntryUseCase = new LogMetricEntryUseCase(metricRepository, metricEntryRepository);
  const getMetricHistoryUseCase = new GetMetricHistoryUseCase(metricRepository, metricEntryRepository);

  const createActivityCategoryUseCase = new CreateActivityCategoryUseCase(activityCategoryRepository);
  const listActivityCategoriesUseCase = new ListActivityCategoriesUseCase(activityCategoryRepository);
  const reorderActivityCategoriesUseCase = new ReorderActivityCategoriesUseCase(activityCategoryRepository);
  const deleteActivityCategoryUseCase = new DeleteActivityCategoryUseCase(activityCategoryRepository);
  const createActivityUseCase = new CreateActivityUseCase(activityCategoryRepository, activityRepository);
  const listActivitiesUseCase = new ListActivitiesUseCase(activityCategoryRepository, activityRepository);
  const listActivitiesForDateUseCase = new ListActivitiesForDateUseCase(listActivitiesUseCase, activityLogRepository);
  const reorderActivitiesUseCase = new ReorderActivitiesUseCase(activityCategoryRepository, activityRepository);
  const deleteActivityUseCase = new DeleteActivityUseCase(activityCategoryRepository, activityRepository);
  const getDailyFeedbackUseCase = new GetDailyFeedbackUseCase(dailyFeedbackRepository);
  const putDailyFeedbackUseCase = new PutDailyFeedbackUseCase(dailyFeedbackRepository);
  const putActivityLogUseCase = new PutActivityLogUseCase(
    activityRepository,
    activityCategoryRepository,
    activityLogRepository,
  );
  const createFixedRoutineUseCase = new CreateFixedRoutineUseCase(
    fixedRoutineRepository,
    activityRepository,
    activityCategoryRepository,
  );
  const listFixedRoutinesUseCase = new ListFixedRoutinesUseCase(fixedRoutineRepository);
  const listFixedRoutinesForDateUseCase = new ListFixedRoutinesForDateUseCase(
    fixedRoutineRepository,
    routineLogRepository,
  );
  const deleteFixedRoutineUseCase = new DeleteFixedRoutineUseCase(fixedRoutineRepository);
  const putRoutineLogUseCase = new PutRoutineLogUseCase(fixedRoutineRepository, routineLogRepository, activityLogRepository);
  const updateFixedRoutineUseCase = new UpdateFixedRoutineUseCase(
    fixedRoutineRepository,
    activityRepository,
    activityCategoryRepository,
  );
  const getDailyProductivityUseCase = new GetDailyProductivityUseCase(
    fixedRoutineRepository,
    routineLogRepository,
    activityLogRepository,
  );

  // Declarados acá (no junto a los otros use-cases de body-progress) porque
  // AcceptSuggestionUseCase depende de CreateFixedRoutineUseCase (para
  // materializar la rutina cuando se acepta una sugerencia create_routine),
  // que recién queda declarado arriba.
  const detectActivityPatternsUseCase = new DetectActivityPatternsUseCase(activityLogRepository);
  const detectRoutinePatternsUseCase = new DetectRoutinePatternsUseCase(routineLogRepository);
  const generateSuggestionsUseCase = new GenerateSuggestionsUseCase(
    detectActivityPatternsUseCase,
    detectRoutinePatternsUseCase,
    activitySuggestionRepository,
    suggestionFeedbackRepository,
    userSuggestionSettingsRepository,
    fixedRoutineRepository,
  );
  const listSuggestionsUseCase = new ListSuggestionsUseCase(
    activitySuggestionRepository,
    detectActivityPatternsUseCase,
    detectRoutinePatternsUseCase,
  );
  const acceptSuggestionUseCase = new AcceptSuggestionUseCase(
    activitySuggestionRepository,
    suggestionFeedbackRepository,
    activityRepository,
    createFixedRoutineUseCase,
    updateFixedRoutineUseCase,
    putRoutineLogUseCase,
  );
  const dismissSuggestionUseCase = new DismissSuggestionUseCase(activitySuggestionRepository, suggestionFeedbackRepository);
  const clearSuggestionHistoryUseCase = new ClearSuggestionHistoryUseCase(
    activitySuggestionRepository,
    suggestionFeedbackRepository,
  );
  const getSuggestionSettingsUseCase = new GetSuggestionSettingsUseCase(userSuggestionSettingsRepository);
  const updateSuggestionSettingsUseCase = new UpdateSuggestionSettingsUseCase(userSuggestionSettingsRepository);

  const listActivityLogsUseCase = new ListActivityLogsUseCase(activityLogRepository);

  const getFinanceSettingsUseCase = new GetFinanceSettingsUseCase(financeSettingsRepository);
  const updateFinanceSettingsUseCase = new UpdateFinanceSettingsUseCase(financeSettingsRepository);
  const chargeDueFixedExpensesUseCase = new AtomicChargeDueFixedExpensesUseCase(
    fixedMonthlyExpenseRepository,
    fixedExpenseChargeRepository,
    financeSettingsRepository,
  );
  const getFinanceWeekSummaryUseCase = new GetFinanceWeekSummaryUseCase(
    moneyEntryRepository,
    financeSettingsRepository,
    financeDebtPaymentRepository,
    financeSavingsRepository,
    dailyExpenseRepository,
    fixedMonthlyExpenseRepository,
    chargeDueFixedExpensesUseCase,
    fixedExpenseChargeRepository,
  );
  const createMoneyEntryUseCase = new CreateMoneyEntryUseCase(moneyEntryRepository, financeSettingsRepository);
  const updateMoneyEntryUseCase = new UpdateMoneyEntryUseCase(moneyEntryRepository, financeSettingsRepository);
  const deleteMoneyEntryUseCase = new DeleteMoneyEntryUseCase(moneyEntryRepository, financeSettingsRepository);
  const financeDebtRepository = new MysqlFinanceDebtRepository(pool);
  const financeDebtController = new FinanceDebtController(
    new DebtsUseCase(financeDebtRepository),
    new DebtRecordsUseCase(financeDebtRepository),
  );
  const createSavingsEntryUseCase = new CreateSavingsEntryUseCase(financeSavingsRepository);
  const listFinanceAnnualIncomeUseCase = new ListFinanceAnnualIncomeUseCase(
    financeAnnualIncomeRepository,
    moneyEntryRepository,
  );
  const upsertFinanceAnnualIncomeUseCase = new UpsertFinanceAnnualIncomeUseCase(financeAnnualIncomeRepository);
  const deleteFinanceAnnualIncomeUseCase = new DeleteFinanceAnnualIncomeUseCase(financeAnnualIncomeRepository);
  const reconcileWalletUseCase = new ReconcileWalletUseCase(financeSettingsRepository);
  const getMonthlyBudgetUseCase = new GetMonthlyBudgetUseCase(
    monthlyBudgetRepository,
    dailyExpenseRepository,
    fixedMonthlyExpenseRepository,
    fixedExpenseChargeRepository,
  );
  const updateMonthlyBudgetUseCase = new UpdateMonthlyBudgetUseCase(monthlyBudgetRepository, financeSettingsRepository);
  const getSavingsSummaryUseCase = new GetSavingsSummaryUseCase(
    moneyEntryRepository,
    dailyExpenseRepository,
    fixedMonthlyExpenseRepository,
    financeDebtPaymentRepository,
    fixedExpenseChargeRepository,
  );
  const financeIncomeConfirmationRepository = new MysqlFinanceIncomeConfirmationRepository(pool);
  const getFinanceOutlookUseCase = new GetFinanceOutlookUseCase(
    financeIncomeConfirmationRepository,
    financeSettingsRepository,
    fixedMonthlyExpenseRepository,
    fixedExpenseChargeRepository,
    creditCardRepository,
    chargeDueFixedExpensesUseCase,
    cardInstallmentRepository,
  );
  const confirmExpectedIncomeUseCase = new ConfirmExpectedIncomeUseCase(
    financeIncomeConfirmationRepository,
    financeSettingsRepository,
  );

  const createCreditCardUseCase = new CreateCreditCardUseCase(creditCardRepository);
  const listCreditCardsUseCase = new ListCreditCardsUseCase(creditCardRepository);
  const updateCreditCardUseCase = new UpdateCreditCardUseCase(creditCardRepository);
  const deleteCreditCardUseCase = new DeleteCreditCardUseCase(creditCardRepository);
  const listCardInstallmentsUseCase = new ListCardInstallmentsUseCase(creditCardRepository, cardInstallmentRepository);
  const createCardInstallmentUseCase = new CreateCardInstallmentUseCase(creditCardRepository, cardInstallmentRepository);
  const payCardInstallmentUseCase = new PayCardInstallmentUseCase(cardInstallmentRepository);
  const deleteCardInstallmentUseCase = new DeleteCardInstallmentUseCase(cardInstallmentRepository);
  const dismissExpectedIncomeUseCase = new DismissExpectedIncomeUseCase(financeIncomeConfirmationRepository);

  const listDailyExpensesUseCase = new ListDailyExpensesUseCase(dailyExpenseRepository);
  const expenseCategoryRepository = new MysqlExpenseCategoryRepository(pool);
  const createDailyExpenseUseCase = new CreateDailyExpenseUseCase(
    dailyExpenseRepository,
    financeSettingsRepository,
    expenseCategoryRepository,
  );
  const updateDailyExpenseUseCase = new UpdateDailyExpenseUseCase(
    dailyExpenseRepository,
    financeSettingsRepository,
    expenseCategoryRepository,
  );
  const expenseCategoriesController = new ExpenseCategoriesController(
    new ListExpenseCategoriesUseCase(expenseCategoryRepository),
    new CreateExpenseCategoryUseCase(expenseCategoryRepository),
    new RenameExpenseCategoryUseCase(expenseCategoryRepository),
    new DeleteExpenseCategoryUseCase(expenseCategoryRepository),
    new GetSpendingByCategoryUseCase(expenseCategoryRepository),
    new GetMonthlyTrendUseCase(
      moneyEntryRepository,
      dailyExpenseRepository,
      fixedExpenseChargeRepository,
      financeDebtPaymentRepository,
      getSavingsSummaryUseCase,
    ),
  );
  const deleteDailyExpenseUseCase = new DeleteDailyExpenseUseCase(dailyExpenseRepository, financeSettingsRepository);
  const listFixedExpensesUseCase = new ListFixedExpensesUseCase(fixedMonthlyExpenseRepository);
  const createFixedExpenseUseCase = new CreateFixedExpenseUseCase(fixedMonthlyExpenseRepository);
  const updateFixedExpenseUseCase = new UpdateFixedExpenseUseCase(fixedMonthlyExpenseRepository, fixedExpenseChargeRepository);
  const deleteFixedExpenseUseCase = new DeleteFixedExpenseUseCase(fixedMonthlyExpenseRepository);
  // Read-only: it gets no charging use case.
  const getPersonalAnalyticsSummaryUseCase = new GetPersonalAnalyticsSummaryUseCase(
    personalAnalyticsRepository,
    activityGoalRepository,
    activityLogRepository,
    userTrainingSettingsRepository,
    new GetMoneyAnalyticsUseCase(
      moneyEntryRepository,
      dailyExpenseRepository,
      fixedMonthlyExpenseRepository,
      financeSettingsRepository,
      fixedExpenseChargeRepository,
      expenseCategoryRepository,
      userModuleSettingsRepository,
      personalAnalyticsRepository,
    ),
  );
  const getExpensesSummaryUseCase = new GetExpensesSummaryUseCase(
    moneyEntryRepository,
    dailyExpenseRepository,
    fixedMonthlyExpenseRepository,
    financeSettingsRepository,
    chargeDueFixedExpensesUseCase,
    fixedExpenseChargeRepository,
  );

  const getWeightYearUseCase = new GetWeightYearUseCase(weightEntryRepository, weightSettingsRepository);
  const putWeightMonthUseCase = new PutWeightMonthUseCase(weightEntryRepository);
  const putWeightMonthNoteUseCase = new PutWeightMonthNoteUseCase(weightEntryRepository);
  const getWeightSettingsUseCase = new GetWeightSettingsUseCase(weightSettingsRepository);
  const putWeightSettingsUseCase = new PutWeightSettingsUseCase(weightSettingsRepository);
  const getWeightYearlyExtremesUseCase = new GetWeightYearlyExtremesUseCase(weightEntryRepository, weightSettingsRepository);

  const getWeeklyLogYearUseCase = new GetWeeklyLogYearUseCase(activityLogRepository, productivitySettingsRepository);
  const getWeeklyLogWeekUseCase = new GetWeeklyLogWeekUseCase(
    activityLogRepository,
    productivitySettingsRepository,
    weekNoteRepository,
  );
  const getWeeklyTrendUseCase = new GetWeeklyTrendUseCase(activityLogRepository, productivitySettingsRepository);
  const putWeekNotesUseCase = new PutWeekNotesUseCase(weekNoteRepository);
  const listAnnualCountersUseCase = new ListAnnualCountersUseCase(annualCounterRepository);
  const createAnnualCounterUseCase = new CreateAnnualCounterUseCase(annualCounterRepository);
  const deleteAnnualCounterUseCase = new DeleteAnnualCounterUseCase(annualCounterRepository);

  const getHomeSummaryUseCase = new GetHomeSummaryUseCase(
    activityLogRepository,
    getWeeklyLogWeekUseCase,
    moneyEntryRepository,
    bodyMeasurementRepository,
    bodyGoalRepository,
    getSavingsSummaryUseCase,
    routineLogRepository,
  );

  const createWorkoutUseCase = new CreateWorkoutUseCase(workoutRepository);
  const updateWorkoutUseCase = new UpdateWorkoutUseCase(workoutRepository);
  const createWorkoutRoutineUseCase = new CreateWorkoutRoutineUseCase(workoutRoutineRepository);
  const updateWorkoutRoutineUseCase = new UpdateWorkoutRoutineUseCase(workoutRoutineRepository);
  const listWorkoutRoutinesUseCase = new ListWorkoutRoutinesUseCase(workoutRoutineRepository);
  const deleteWorkoutRoutineUseCase = new DeleteWorkoutRoutineUseCase(workoutRoutineRepository);
  const listWorkoutsForWeekUseCase = new ListWorkoutsForWeekUseCase(workoutRepository);
  const deleteWorkoutUseCase = new DeleteWorkoutUseCase(workoutRepository);
  const getWorkoutPerformanceUseCase = new GetWorkoutPerformanceUseCase(workoutRepository);
  const getTrainingStreakUseCase = new GetTrainingStreakUseCase(workoutRepository, userTrainingSettingsRepository);
  const getTrainingSettingsUseCase = new GetTrainingSettingsUseCase(userTrainingSettingsRepository);
  const updateTrainingSettingsUseCase = new UpdateTrainingSettingsUseCase(userTrainingSettingsRepository);

  // --- Controllers ---
  const authController = new AuthController(
    registerUserUseCase,
    loginUserUseCase,
    loginWithGoogleUseCase,
    refreshAccessTokenUseCase,
  );
  const userController = new UserController(getUserModuleSettingsUseCase, updateUserModuleSettingsUseCase);
  const bodyProgressController = new BodyProgressController(
    createBodyMeasurementUseCase,
    updateBodyMeasurementUseCase,
    deleteBodyMeasurementUseCase,
    listBodyMeasurementsUseCase,
    getBodyProgressSummaryUseCase,
    setBodyGoalUseCase,
    getBodyGoalHistoryUseCase,
  );
  const metricController = new MetricController(createMetricUseCase, listMetricsUseCase);
  const metricEntryController = new MetricEntryController(logMetricEntryUseCase, getMetricHistoryUseCase);
  const activityCategoryController = new ActivityCategoryController(
    createActivityCategoryUseCase,
    listActivityCategoriesUseCase,
    reorderActivityCategoriesUseCase,
    deleteActivityCategoryUseCase,
  );
  const activityController = new ActivityController(
    createActivityUseCase,
    listActivitiesUseCase,
    listActivitiesForDateUseCase,
    reorderActivitiesUseCase,
    deleteActivityUseCase,
    putActivityLogUseCase,
    getDailyFeedbackUseCase,
    putDailyFeedbackUseCase,
    getDailyProductivityUseCase,
    new ListActivityGoalsUseCase(activityGoalRepository),
    new PutActivityGoalUseCase(activityRepository, activityCategoryRepository, activityGoalRepository),
  );
  const fixedRoutineController = new FixedRoutineController(
    createFixedRoutineUseCase,
    listFixedRoutinesUseCase,
    listFixedRoutinesForDateUseCase,
    deleteFixedRoutineUseCase,
    putRoutineLogUseCase,
    updateFixedRoutineUseCase,
  );
  const activityLogController = new ActivityLogController(listActivityLogsUseCase);
  const activitySuggestionController = new ActivitySuggestionController(
    generateSuggestionsUseCase,
    listSuggestionsUseCase,
    acceptSuggestionUseCase,
    dismissSuggestionUseCase,
    clearSuggestionHistoryUseCase,
    getSuggestionSettingsUseCase,
    updateSuggestionSettingsUseCase,
  );
  const financeController = new FinanceController(
    getFinanceSettingsUseCase,
    updateFinanceSettingsUseCase,
    getFinanceWeekSummaryUseCase,
    createMoneyEntryUseCase,
    updateMoneyEntryUseCase,
    deleteMoneyEntryUseCase,
    createSavingsEntryUseCase,
    listFinanceAnnualIncomeUseCase,
    upsertFinanceAnnualIncomeUseCase,
    deleteFinanceAnnualIncomeUseCase,
    reconcileWalletUseCase,
    getMonthlyBudgetUseCase,
    updateMonthlyBudgetUseCase,
    getSavingsSummaryUseCase,
    getFinanceOutlookUseCase,
    confirmExpectedIncomeUseCase,
    dismissExpectedIncomeUseCase,
  );
  const creditCardController = new CreditCardController(
    createCreditCardUseCase,
    listCreditCardsUseCase,
    updateCreditCardUseCase,
    deleteCreditCardUseCase,
    listCardInstallmentsUseCase,
    createCardInstallmentUseCase,
    payCardInstallmentUseCase,
    deleteCardInstallmentUseCase,
  );
  const expensesController = new ExpensesController(
    listDailyExpensesUseCase,
    createDailyExpenseUseCase,
    updateDailyExpenseUseCase,
    deleteDailyExpenseUseCase,
    listFixedExpensesUseCase,
    createFixedExpenseUseCase,
    updateFixedExpenseUseCase,
    deleteFixedExpenseUseCase,
    getExpensesSummaryUseCase,
    new ListRecentExpenseConceptsUseCase(dailyExpenseRepository),
    expenseCategoriesController,
  );
  const weightController = new WeightController(
    getWeightYearUseCase,
    putWeightMonthUseCase,
    putWeightMonthNoteUseCase,
    getWeightSettingsUseCase,
    putWeightSettingsUseCase,
    getWeightYearlyExtremesUseCase,
  );
  const weeklyLogController = new WeeklyLogController(
    getWeeklyLogYearUseCase,
    getWeeklyLogWeekUseCase,
    getWeeklyTrendUseCase,
    putWeekNotesUseCase,
    listAnnualCountersUseCase,
    createAnnualCounterUseCase,
    deleteAnnualCounterUseCase,
  );
  const homeController = new HomeController(getHomeSummaryUseCase);
  const analyticsController = new AnalyticsController(getPersonalAnalyticsSummaryUseCase);
  const workoutController = new WorkoutController(
    createWorkoutUseCase,
    updateWorkoutUseCase,
    listWorkoutsForWeekUseCase,
    deleteWorkoutUseCase,
    getWorkoutPerformanceUseCase,
    getTrainingStreakUseCase,
    getTrainingSettingsUseCase,
    updateTrainingSettingsUseCase,
    new GetLastExercisePerformanceUseCase(workoutRepository),
    new GetExerciseRecordsUseCase(workoutRepository),
  );
  const workoutRoutineController = new WorkoutRoutineController(
    createWorkoutRoutineUseCase,
    updateWorkoutRoutineUseCase,
    listWorkoutRoutinesUseCase,
    deleteWorkoutRoutineUseCase,
  );
  const exerciseCatalogController = new ExerciseCatalogController(new ManageExerciseCatalogUseCase(new MysqlExerciseCatalogRepository(pool)));

  // --- Cross-cutting middlewares ---
  const authenticateMiddleware = authenticate(tokenService);

  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.corsOrigin, credentials: true }));
  app.use(compression());

  // Fail fast instead of piling up hung connections under load.
  app.use(timeout(REQUEST_TIMEOUT));
  app.use((req, _res, next) => {
    if (!req.timedout) next();
  });

  // Mounted before the global body parser: the import has its own, larger limit.
  const dataTransferRepository = new MysqlDataTransferRepository(pool);
  const dataTransferController = new DataTransferController(
    new ExportUserDataUseCase(dataTransferRepository),
    new ImportUserDataUseCase(dataTransferRepository),
  );
  app.use('/api/data', globalRateLimiter, dataTransferRoutes(dataTransferController, authenticateMiddleware));

  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());

  app.get('/', (_req, res) => res.status(200).send('api working'));

  app.get('/health', (_req, res) => res.status(200).json({ status: 'ok' }));

  app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
  app.get('/docs.json', (_req, res) => res.status(200).json(swaggerSpec));

  app.use('/api', globalRateLimiter);
  app.use(
    '/api',
    apiRoutes({
      authController,
      userController,
      bodyProgressController,
      metricController,
      metricEntryController,
      activityCategoryController,
      activityController,
      paymentPlanController: new PaymentPlanController(
        new GetPaymentPlanUseCase(
          financeIncomeConfirmationRepository,
          financeSettingsRepository,
          fixedMonthlyExpenseRepository,
          fixedExpenseChargeRepository,
          creditCardRepository,
          chargeDueFixedExpensesUseCase,
          cardInstallmentRepository,
        ),
        new RecordScheduledPaymentUseCase(fixedMonthlyExpenseRepository, fixedExpenseChargeRepository),
      ),
      activityTimerController: new ActivityTimerController(
        new ActivityTimerUseCase(
          activityRepository,
          activityCategoryRepository,
          new MysqlActivityTimerRepository(pool, activityLogRepository),
        ),
      ),
      activitySuggestionController,
      fixedRoutineController,
      activityLogController,
      financeController,
      financeDebtController,
      expensesController,
      weightController,
      weeklyLogController,
      homeController,
      analyticsController,
      creditCardController,
      workoutController,
      workoutRoutineController,
      exerciseCatalogController,
      authenticateMiddleware,
      idempotencyRepository,
    }),
  );

  app.use(errorHandler);

  return app;
}
