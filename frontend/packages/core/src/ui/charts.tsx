'use client';

import React, { useState } from 'react';
import { formatCompact, formatDate, formatUnit, type Unit } from '../lib/format';

const COLORS = ['var(--accent)', '#8a97a6'];

interface Series { name: string; points: { date: string; value: number }[] }

/** Grouped daily columns with a readout on hover, focus or tap. */
export function TrendChart({ series, unit, currency }: { series: Series[]; unit: Unit; currency: string }) {
  const [active, setActive] = useState<number | null>(null);
  const days = series[0]?.points ?? [];
  const max = Math.max(1, ...series.flatMap((s) => s.points.map((p) => p.value)));
  const W = 640, H = 220, left = 44, bottom = 22, top = 8;
  const slot = (W - left) / days.length;
  const barWidth = (slot * 0.7) / series.length;
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max);
  const ticks = [0, 0.5, 1].map((t) => t * max);
  const scale = unit === 'kg' ? 1000 : 1;
  const shown = active ?? days.length - 1;

  return (
    <div className="stack-s">
      <div className="row-between">
        <div className="legend">
          {series.map((s, i) => <span key={s.name}><i style={{ background: COLORS[i] }} />{s.name}</span>)}
        </div>
        <span className="small muted num" aria-live="polite">
          {days[shown] && `${formatDate(days[shown].date)}: ${series.map((s) => `${s.name} ${formatUnit(s.points[shown].value, unit, currency)}`).join(', ')}`}
        </span>
      </div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={series.map((s) => `${s.name} by day`).join(' and ')} onMouseLeave={() => setActive(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={W} y1={y(t)} y2={y(t)} stroke="var(--line)" />
            <text x={left - 6} y={y(t) + 4} textAnchor="end">{formatCompact(t / scale)}{unit === 'kg' ? ' t' : ''}</text>
          </g>
        ))}
        {days.map((d, i) => (
          <g key={d.date} tabIndex={0} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => setActive(i)}>
            <rect x={left + i * slot} y={top} width={slot} height={H - top - bottom} fill={active === i ? 'var(--accent-soft)' : 'transparent'} />
            {series.map((s, j) => {
              const value = s.points[i].value;
              return <rect key={s.name} x={left + i * slot + slot * 0.15 + j * barWidth} y={y(value)} width={Math.max(barWidth - 1.5, 1)} height={y(0) - y(value)} rx={1.5} fill={COLORS[j]} />;
            })}
            {i % 2 === (days.length - 1) % 2 && (
              <text x={left + i * slot + slot / 2} y={H - 6} textAnchor="middle">{Number(d.date.slice(8))}</text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

export function BarList({ items, unit, currency }: { items: { label: string; value: number }[]; unit: Unit; currency: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="bars">
      {items.map((item) => (
        <div className="bar-row" key={item.label}>
          <span>{item.label}</span>
          <span className="num">{formatUnit(item.value, unit, currency)}</span>
          <span className="bar-track"><i style={{ width: `${Math.max((item.value / max) * 100, 0)}%` }} /></span>
        </div>
      ))}
    </div>
  );
}
