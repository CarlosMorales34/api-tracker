import { MoneyEntryRecurrence } from '../../../domain/entities/money-entry.entity';
import { ConfirmedOccurrence, IncomeDismissal, IncomeRecord } from '../../../domain/repositories/finance-income-confirmation.repository';
import { addDaysUTC, formatDateOnly, parseDateOnly } from '../../../shared/utils/week';
import { occurrencesAfter } from '../../../shared/utils/recurrence';

// Pay day can move to the previous business day, so it can be confirmed early.
const EARLY_CONFIRM_DAYS = 3;
// Older missed occurrences are dropped instead of piling up.
const PENDING_LOOKBACK_DAYS = 45;
// A series with no record for this long is no longer expected.
const STALE_AFTER_DAYS = 75;
const STALE_AFTER_DAYS_YEARLY = 400;

export interface ExpectedIncome {
  seriesKey: string;
  name: string;
  amount: number;
  currency: string | null;
  recurrence: MoneyEntryRecurrence;
  date: string;
}

export interface PendingIncome extends ExpectedIncome {
  // Later occurrences of the same series that wait behind this one.
  laterPending: number;
}

export interface ExpectedIncomeResult {
  // The oldest unconfirmed occurrence of each series that can be confirmed now.
  pending: PendingIncome[];
  // The first unconfirmed occurrence after today.
  next: ExpectedIncome | null;
  // Currencies of the series still expected.
  currencies: string[];
  // Every unconfirmed occurrence after today, soonest first.
  upcoming: ExpectedIncome[];
  // The latest pay day up to today: where the current pay period began.
  lastPayDay: string | null;
}

export function incomeSeriesKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function shift(dateIso: string, days: number): string {
  return formatDateOnly(addDaysUTC(parseDateOnly(dateIso), days));
}

const anchorOf = (record: IncomeRecord) => record.confirmedDate ?? record.weekStartDate;

// Recurring records with the same name are one series: the latest one says how
// much and how often. One-off records never touch it; staleness retires it.
export function deriveExpectedIncome(
  records: IncomeRecord[],
  confirmed: ConfirmedOccurrence[],
  today: string,
  dismissals: IncomeDismissal[] = [],
): ExpectedIncomeResult {
  const heads = new Map<string, IncomeRecord>();
  const lastRecorded = new Map<string, number>();
  for (const record of records) {
    if (record.recurrence === 'unique') continue;
    const key = incomeSeriesKey(record.name);
    lastRecorded.set(key, Math.max(record.createdAt, lastRecorded.get(key) ?? 0));
    const head = heads.get(key);
    const isLater =
      !head ||
      anchorOf(record) > anchorOf(head) ||
      (anchorOf(record) === anchorOf(head) && record.createdAt > head.createdAt);
    if (isLater) heads.set(key, record);
  }

  const skipped = dismissals.filter((dismissal) => dismissal.scope === 'occurrence');
  const done = new Set([...confirmed, ...skipped].map((occurrence) => `${occurrence.seriesKey}|${occurrence.date}`));
  // A dismissed series comes back only if the income is recorded again later.
  const isDismissed = (seriesKey: string) =>
    dismissals.some(
      (dismissal) =>
        dismissal.scope === 'series' && dismissal.seriesKey === seriesKey && lastRecorded.get(seriesKey)! <= dismissal.createdAt,
    );
  const pending: PendingIncome[] = [];
  const currencies = new Set<string>();
  const later: ExpectedIncome[] = [];
  let next: ExpectedIncome | null = null;
  let lastPayDay: string | null = null;
  const reached = (date: string) => {
    if (date <= today && (!lastPayDay || date > lastPayDay)) lastPayDay = date;
  };
  // A yearly income alone would stretch the horizon to months of commitments.
  let hasShortSeries = false;

  for (const [seriesKey, head] of heads) {
    const { recurrence } = head;
    const anchor = anchorOf(head);
    const staleAfter = recurrence === 'yearly' ? STALE_AFTER_DAYS_YEARLY : STALE_AFTER_DAYS;
    if (anchor < shift(today, -staleAfter) || isDismissed(seriesKey)) continue;

    if (recurrence !== 'yearly') {
      hasShortSeries = true;
      // Earlier records too: one confirmed ahead of time is dated after today.
      records.filter((record) => incomeSeriesKey(record.name) === seriesKey).forEach((record) => reached(anchorOf(record)));
      occurrencesAfter(anchor, recurrence, today).forEach(reached);
    }
    if (head.currency) currencies.add(head.currency);
    const income = (date: string): ExpectedIncome => ({
      seriesKey,
      name: head.name.trim(),
      amount: head.amount,
      currency: head.currency,
      recurrence,
      date,
    });

    // Far enough ahead to hold the next occurrence of any recurrence.
    const horizon = shift(today > anchor ? today : anchor, 800);
    const open = occurrencesAfter(anchor, recurrence, horizon).filter((date) => !done.has(`${seriesKey}|${date}`));

    const due = open.filter(
      (date) => date >= shift(today, -PENDING_LOOKBACK_DAYS) && date <= shift(today, EARLY_CONFIRM_DAYS),
    );
    if (due[0]) pending.push({ ...income(due[0]), laterPending: due.length - 1 });

    later.push(...open.filter((date) => date > today).map(income));
    const upcoming = open.find((date) => date > today);
    if (upcoming && (!next || upcoming < next.date)) next = income(upcoming);
  }

  pending.sort((a, b) => a.date.localeCompare(b.date));
  later.sort((a, b) => a.date.localeCompare(b.date));
  return { pending, next: hasShortSeries ? next : null, currencies: [...currencies], upcoming: hasShortSeries ? later : [], lastPayDay };
}
