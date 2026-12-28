import { DomainError } from '../../domain/errors/domain.error';
import { DataRow, DataValue } from '../../domain/repositories/data-transfer.repository';
import { EXPORT_APP, EXPORT_VERSION, ImportFile } from '../../application/use-cases/data-transfer/data-transfer-file';
import { Column, TableSpec, tableSpec } from '../../application/use-cases/data-transfer/data-transfer-tables';

// The file is untrusted input: every table, column and value is checked before
// anything reaches the database.

const MAX_ROWS = 200_000;
const MAX_TEXT_BYTES = 65_535;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isWeekday = (value: unknown) => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 6;

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

function isJson(value: string, shape: 'reps' | 'weights' | 'weekdays' | 'object'): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return false;
  }
  if (shape === 'object') return isObject(parsed);
  if (!Array.isArray(parsed) || parsed.length > 100) return false;
  if (shape === 'weekdays') return parsed.every(isWeekday);
  if (shape === 'reps') return parsed.every((item) => Number.isInteger(item) && item >= 0);
  return parsed.every((item) => item === null || (typeof item === 'number' && Number.isFinite(item) && item >= 0));
}

// undefined = not a valid value for the column.
function check(column: Column, value: unknown): DataValue | undefined {
  if (column.type === 'bool') {
    return value === true || value === 1 ? 1 : value === false || value === 0 ? 0 : undefined;
  }
  if (column.type === 'int') {
    return Number.isInteger(value) && (value as number) >= column.min && (value as number) <= column.max
      ? (value as number)
      : undefined;
  }
  if (column.type === 'double') return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string') return undefined;
  const valid = {
    id: () => /^[A-Za-z0-9_-]{1,36}$/.test(value),
    string: () => column.type === 'string' && [...value].length <= column.max,
    text: () => Buffer.byteLength(value, 'utf8') <= MAX_TEXT_BYTES,
    decimal: () =>
      column.type === 'decimal' &&
      new RegExp(`^-?\\d{1,${column.precision - column.scale}}(\\.\\d{1,${column.scale}})?$`).test(value),
    date: () => isDate(value),
    datetime: () => /^.{10} ([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(value) && isDate(value.slice(0, 10)),
    time: () => /^-?\d{2,3}:[0-5]\d:[0-5]\d$/.test(value) && Math.abs(Number.parseInt(value, 10)) <= 838,
    enum: () => column.type === 'enum' && column.values.includes(value),
    json: () => column.type === 'json' && Buffer.byteLength(value, 'utf8') <= MAX_TEXT_BYTES && isJson(value, column.shape),
    weekdayList: () => /^([0-6](,[0-6]){0,6})?$/.test(value),
  }[column.type]();
  return valid ? value : undefined;
}

function parseRow(spec: TableSpec, raw: unknown): DataRow {
  if (!isObject(raw)) throw new DomainError(`El archivo tiene una fila que no es válida en "${spec.name}".`);
  for (const name of Object.keys(raw)) {
    // Any owner written in the file is ignored.
    if (name !== 'user_id' && !Object.hasOwn(spec.columns, name)) {
      throw new DomainError(`El archivo tiene un campo desconocido en "${spec.name}": "${name.slice(0, 60)}".`);
    }
  }
  const row: DataRow = {};
  for (const [name, column] of Object.entries(spec.columns)) {
    const invalid = () => new DomainError(`El archivo tiene un valor que no es válido en "${spec.name}.${name}".`);
    const value = Object.hasOwn(raw, name) ? raw[name] : undefined;
    if (value === undefined || value === null) {
      if (column.nullable) {
        if (value === null) row[name] = null;
      } else if (!column.optional) {
        throw invalid();
      }
      continue;
    }
    const checked = check(column, value);
    if (checked === undefined) throw invalid();
    row[name] = checked;
  }
  return row;
}

export function parseImportFile(body: unknown): ImportFile {
  if (!isObject(body) || body.app !== EXPORT_APP || body.version !== EXPORT_VERSION || !isObject(body.tables)) {
    throw new DomainError('El archivo no es una exportación de vitalis que se pueda importar.');
  }
  const tables = new Map<string, DataRow[]>();
  let total = 0;
  for (const [name, rows] of Object.entries(body.tables)) {
    const spec = tableSpec(name);
    if (!spec) throw new DomainError(`El archivo tiene una sección desconocida: "${name.slice(0, 60)}".`);
    if (!Array.isArray(rows)) throw new DomainError(`La sección "${name}" del archivo no es una lista.`);
    total += rows.length;
    if (total > MAX_ROWS) throw new DomainError('El archivo tiene demasiados registros.');
    const parsed = rows.map((row) => parseRow(spec, row));
    if ('id' in spec.columns && new Set(parsed.map((row) => String(row.id).toLowerCase())).size !== parsed.length) {
      throw new DomainError(`El archivo tiene un identificador repetido en "${name}".`);
    }
    tables.set(name, parsed);
  }
  return { tables };
}
