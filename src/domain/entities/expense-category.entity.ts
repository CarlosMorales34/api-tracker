import { DomainError } from '../errors/domain.error';

export const UNCATEGORIZED_NAME = 'Sin categoría';
const MAX_NAME_LENGTH = 60;

export interface ExpenseCategoryProps {
  id: string;
  userId: string;
  name: string;
}

const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function validName(value: string): string {
  const name = value.trim();
  if (!name || name.length > MAX_NAME_LENGTH) {
    throw new DomainError(`El nombre de la categoría debe tener entre 1 y ${MAX_NAME_LENGTH} caracteres`);
  }
  if (fold(name) === fold(UNCATEGORIZED_NAME)) {
    throw new DomainError(`"${UNCATEGORIZED_NAME}" ya existe: es la categoría por defecto`);
  }
  return name;
}

export class ExpenseCategory {
  private constructor(private props: ExpenseCategoryProps) {}

  static create(props: ExpenseCategoryProps): ExpenseCategory {
    return new ExpenseCategory({ ...props, name: validName(props.name) });
  }

  static fromPersistence(props: ExpenseCategoryProps): ExpenseCategory {
    return new ExpenseCategory(props);
  }

  get id(): string {
    return this.props.id;
  }

  get userId(): string {
    return this.props.userId;
  }

  get name(): string {
    return this.props.name;
  }

  rename(name: string): void {
    this.props.name = validName(name);
  }

  toJSON(): { id: string; name: string } {
    return { id: this.props.id, name: this.props.name };
  }
}
