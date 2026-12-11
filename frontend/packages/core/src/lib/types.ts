export interface FieldMeta {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'money' | 'date' | 'select' | 'ref' | 'email' | 'phone' | 'lines';
  required?: boolean;
  options?: string[];
  ref?: { module: string; key: string };
  unit?: string;
  min?: number;
  max?: number;
  computed?: boolean;
  auto?: string;
  table?: boolean;
  help?: string;
  default?: string | number;
}

export interface ModuleMeta {
  key: string;
  label: string;
  singular: string;
  group: string;
  description: string;
  icon: string;
  titleKey: string;
  dateKey?: string;
  fields: FieldMeta[];
  status?: { key: string; approval?: string[] };
}

export interface Meta {
  vertical: 'steel' | 'garments' | 'retail';
  groups: string[];
  modules: ModuleMeta[];
}

export type Row = Record<string, any> & { id: string };

export interface Option { value: string; label: string; price?: number; stock?: number }
