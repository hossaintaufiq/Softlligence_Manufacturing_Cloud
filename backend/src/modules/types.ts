import type { RecordData, Row, Vertical } from '../core/types';

export type FieldType =
  | 'text' | 'textarea' | 'number' | 'money' | 'date' | 'select' | 'ref' | 'email' | 'phone' | 'lines';

export interface Field {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: string[];
  /** Points at another module; the stored value is that record's `key` field. */
  ref?: { module: string; key: string };
  unit?: string;
  min?: number;
  max?: number;
  /** Calculated by the server; never accepted from the client. */
  computed?: boolean;
  /** Document number generated when left blank, e.g. "PO" -> PO-0007. */
  auto?: string;
  unique?: boolean;
  /** Show as a table column. */
  table?: boolean;
  help?: string;
  default?: string | number;
}

export interface RuleContext {
  /** All rows of a module in this tenant. */
  rows(module: string): Row[];
  find(module: string, key: string, value: unknown): Row | undefined;
  /** Sum a numeric field over matching rows, ignoring the record being edited. */
  sum(module: string, field: string, where: (r: Row) => boolean): number;
  /** Id of the record being edited, if any. */
  editingId?: string;
}

export interface ModuleDef {
  key: string;
  label: string;
  singular: string;
  group: string;
  description: string;
  icon: string;
  /** Field that identifies a record to a person. */
  titleKey: string;
  dateKey?: string;
  fields: Field[];
  /** Workflow field. Moving a record into an `approval` value needs the approve permission. */
  status?: { key: string; approval?: string[] };
  /** Master data is not expanded when tracing a record through the process. */
  master?: boolean;
  /** Server-side calculated fields, applied on every create and update. */
  compute?: (data: RecordData, ctx: RuleContext) => RecordData;
  /** Business rules. Return field errors to reject the write. */
  validate?: (data: RecordData, ctx: RuleContext) => Record<string, string> | void;
  /** Fields calculated when read, because they depend on other records. */
  derive?: (row: Row, ctx: RuleContext) => RecordData;
}

export interface RoleTemplate {
  slug: string;
  name: string;
  description: string;
  permissions: string[];
}

export interface VerticalDef {
  key: Vertical;
  name: string;
  groups: string[];
  modules: ModuleDef[];
  roles: RoleTemplate[];
  /**
   * Balances that must never go negative. Returns one stable sentence per
   * broken balance; an edit or delete that adds a new one is refused.
   */
  invariants: (ctx: RuleContext) => string[];
}
