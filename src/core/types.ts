export type Day = string; // Fecha local en formato AAAA-MM-DD.

export interface Concept {
  id: string;
  code: string;
  description: string;
  unit: string;
  quantity: number;
  price: number;
  /** «build» viene de obras anteriores: el precio se componía desde el costo directo. */
  pricing: string;
  indirect: number;
  profit: number;
  charges: number;
  start: Day;
  end: Day;
  daily?: {date: Day; quantity: number}[];
  /** Reparto de dinero propio. Si falta, el dinero sigue a las cantidades. */
  amounts?: {date: Day; amount: number}[];
  materialId?: string;
}

export interface Progress {
  id: string;
  conceptId: string;
  start: Day;
  /** Fecha de la medición. */
  end: Day;
  /** Avance acumulado. */
  percent: number;
  quantity?: number;
  note?: string;
}

export interface Expense {
  id: string;
  conceptId: string;
  date: Day;
  label: string;
  amount: number;
  iva: number;
  quantity: number;
  unit: string;
  category: string;
}

export interface CashEntry {
  id: string;
  date: Day;
  label: string;
  /** «payment» solo existe en obras creadas antes de unir gastos y pagos. */
  kind: 'income' | 'payment';
  amount: number;
  iva?: number;
  category?: string;
}

export interface Resource {
  id: string;
  name: string;
  kind: string;
  unit: string;
  quantity: number | null;
  price: number | null;
  notes: string;
  imageId?: string;
}

export interface ProgramChange {
  id: string;
  at: string;
  author: string;
  action: string;
  detail: string;
  reason: string;
}

export interface Project {
  id: string;
  name: string;
  type: string;
  dimensions: string;
  start: Day;
  end: Day;
  iva: number | null;
  concepts: Concept[];
  progress: Progress[];
  expenses: Expense[];
  notes: string[];
  baseline?: {approvedAt: string; subtotal: number};
  reminder?: {date: Day; text: string};
  resources?: Resource[];
  cash?: CashEntry[];
  changes?: ProgramChange[];
  example?: boolean;
}

/** Quién confirma un cambio al programa fijo, y por qué. */
export interface ProgramEdit {
  author: string;
  reason: string;
}

export interface Profile {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  company: string;
}
