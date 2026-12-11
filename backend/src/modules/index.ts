import type { Vertical } from '../core/types';
import type { ModuleDef, VerticalDef } from './types';
import { steel } from './steel';
import { garments } from './garments';
import { retail } from './retail';

export const verticals: Record<Vertical, VerticalDef> = { steel, garments, retail };

export const findModule = (vertical: Vertical, key: string): ModuleDef | undefined =>
  verticals[vertical].modules.find((m) => m.key === key);
