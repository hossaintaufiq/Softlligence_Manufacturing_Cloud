import React from 'react';
import {
  Activity, Banknote, Box, Building2, Calculator, Calendar, Circle, ClipboardList, Coins, Cog, Factory, FileText,
  Flame, FlaskConical, Gauge, History, KeyRound, Layers, LayoutDashboard, Megaphone, Monitor, Package, Palette,
  Receipt, Scale, Scissors, Send, Settings, ShieldCheck, Ship, Shirt, ShoppingCart, SlidersHorizontal, Star, Store,
  Tag, Truck, Undo2, UserCog, Users, Wallet, Wrench, Zap, type LucideIcon,
} from 'lucide-react';

const icons: Record<string, LucideIcon> = {
  logo: Factory, home: LayoutDashboard, activity: Activity, finance: Banknote, box: Box, building: Building2,
  calculator: Calculator, calendar: Calendar, clipboard: ClipboardList, coins: Coins, cog: Cog, file: FileText,
  flame: Flame, flask: FlaskConical, gauge: Gauge, history: History, key: KeyRound, layers: Layers,
  megaphone: Megaphone, monitor: Monitor, package: Package, palette: Palette, receipt: Receipt, scale: Scale,
  scissors: Scissors, send: Send, settings: Settings, shield: ShieldCheck, ship: Ship, shirt: Shirt,
  cart: ShoppingCart, sliders: SlidersHorizontal, star: Star, store: Store, tag: Tag, truck: Truck, undo: Undo2,
  team: UserCog, users: Users, wallet: Wallet, wrench: Wrench, zap: Zap,
};

export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const Glyph = icons[name] ?? Circle;
  return <Glyph size={size} aria-hidden="true" />;
}
