# SQL — vitalis

Para actualizar produccion con analytics y catalogo de ejercicios, seguir
[`docs/prod-deploy-20261016.md`](../docs/prod-deploy-20261016.md). La migracion
038 se ejecuta una sola vez: no es idempotente ni debe incluirse en un bucle
que vuelva a ejecutar migraciones sobre una base existente.

Scripts canónicos (sin `DEFINER`) para crear el schema de `vitalis` en
cualquier entorno (local, staging, prod). Correr en orden ascendente por nombre
de archivo, **sin** los `*_rollback.sql`: deshacen la migración de su número y
borran datos.

```bash
mysql -h <host> -P <port> -u <user> -p < 000_create_database.sql
mysql -h <host> -P <port> -u <user> -p < 001_create_users.sql
# ... y así con cada migración, en orden
```

O todo junto, en una base nueva:

```bash
for f in sql/0*.sql; do
  case "$f" in *rollback*) continue ;; esac
  mysql -h <host> -P <port> -u <user> -p -D vitalis < "$f"
done
```

La 038 se ejecuta una sola vez (no es idempotente).

### Migraciones recientes

Son aditivas y se pueden repetir; la API sigue funcionando mientras no se
corran, sin ofrecer lo que dependa de ellas. Cada una tiene su
`NNN_rollback.sql`.

Desde la 039 los archivos no fijan el nombre de la base: se ejecutan sobre la
base elegida (`mysql -D <base> < archivo.sql`, o seleccionándola en
phpMyAdmin). En producción la base no se llama igual que en local.

| Archivo | Agrega |
|---|---|
| `039_activity_goals.sql` | tabla `activity_goals` |
| `040_finance_expected_income.sql` | recurrencia quincenal y `finance_income_confirmations` |
| `041_workout_set_weights.sql` | `workout_exercises.set_weights` (peso por serie) |
| `042_expense_categories.sql` | `expense_categories` y `daily_expenses.category_id` |
| `043_card_installments.sql` | `credit_cards.cut_off_day`, `credit_card_installments`, `finance_income_dismissals` |
| `044_routine_supersets.sql` | `workout_routine_exercises.superset_with_next` (biseries) |
| `045_activity_timers.sql` | `activity_timers` (cronómetro de actividades) |
| `046_payment_planner.sql` | `fixed_monthly_expenses.frequency`, `start_date`, `end_date`, `charge_mode`, `manual_since` (plan de pagos) |
| `047_exercise_muscle_groups.sql` | `exercise_catalog.muscle_group` (series por grupo muscular) |

En producción (base `vitalist`), la 047 se aplica con
`prod_20261229_muscle_groups.sql`, que se puede repetir.

### Exportar e importar datos

`GET /api/data/export` y `POST /api/data/import` sólo manejan las tablas y
columnas listadas en
`src/application/use-cases/data-transfer/data-transfer-tables.ts`. Una tabla o
columna nueva debe agregarse ahí (o a sus exclusiones): `npm test` falla si
falta.

## Tablas

- `users` — cuentas (email único, password con hash bcrypt)
- `metrics` — métricas definidas por un usuario (`user_id` FK), ej. "Peso"
- `metric_entries` — mediciones registradas para una métrica
- `idempotency_keys` — cache de respuestas por `Idempotency-Key` para
  endpoints POST/PUT, evita efectos duplicados en reintentos de red
- `activity_categories` — categorías de actividades por usuario (ej. "Estudios"), con color
- `activities` — actividades dentro de una categoría (ej. "Lectura")
- `activity_logs` — horas registradas por actividad y día (`UNIQUE(activity_id, log_date)`)
- `fixed_routines` — rutinas fijas recurrentes por usuario (ej. "Trabajaste"), `type` single/range,
  `linked_activity_id` opcional (refleja los horarios de la rutina como
  `activity_log_times` de esa actividad, ver abajo)
- `routine_logs` / `routine_log_times` — registro de una rutina en un día
  específico y sus rangos de hora (1 rango si `single`, 1+ si `range`)
- `activity_log_times` — rangos de hora individuales de un `activity_log`
  (1+ por actividad+día, ej. 13:00-14:00 y 19:00-21:00); `activity_logs.hours`
  es el total recalculado. `source` distingue entradas manuales de las
  reflejadas por una rutina vinculada (`source_routine_id`)
- `finance_entries` — ingresos/gastos por semana (módulo Finanzas)
- `user_finance_settings` — deuda total y moneda por usuario (singleton)
- `finance_debt_payments` / `finance_savings_log` — abonos y ahorro por semana (se suman, no se duplican en settings)
- `daily_expenses` — gasto variable por día (módulo Gastos diarios)
- `expense_categories` — categorías de gasto por usuario
- `credit_cards` / `credit_card_installments` — tarjetas y compras a meses sin intereses
- `finance_income_confirmations` / `finance_income_dismissals` — ingresos esperados confirmados o descartados
- `fixed_monthly_expenses` — gastos fijos recurrentes (seguros, suscripciones)
- `weight_entries` — peso por año/mes (`UNIQUE(user_id,year,month)`) + nota opcional
- `user_weight_settings` — meta de peso por usuario (singleton), incluye
  `goal_direction` (`'lose'|'gain'`, default `'lose'`) — define si "mejor
  histórico" busca el mínimo o el máximo registrado
- `annual_counters` — contadores libres por año (ej. "Libros leídos")
- `week_notes` — reflexión de texto por semana del año
- `user_productivity_settings` — meta de horas productivas semanales (singleton, default 112)
- `workouts` — sesión de entrenamiento por día (`workout_date`, duración total en segundos, comentarios opcionales)
- `workout_exercises` — ejercicios de una sesión (`workout_id` FK), `weight`
  nullable (peso corporal / sin dato), `reps` es JSON (un valor por serie)
- `daily_feedback` — reflexión de texto libre por día, en Actividades
  (`UNIQUE(user_id, log_date)`)
- `workout_routines` — plantillas fijas de entrenamiento por usuario (ej.
  "Día de pierna"), `weekday` opcional (0=domingo..6=sábado, igual que
  `Date#getDay()`) -- si está seteado, el front la recomienda al crear un
  entrenamiento ese día de la semana
- `workout_routine_exercises` — ejercicios objetivo de una rutina
  (`target_sets`, `target_reps`, `suggested_weight` opcional)

Este es el schema canónico. La migración que corre `docker-compose up` (para
desarrollo aislado en contenedor) vive en
`src/infrastructure/database/mysql/migrations/` y debe mantenerse igual a
estos archivos — si cambias uno, cambia el otro.
