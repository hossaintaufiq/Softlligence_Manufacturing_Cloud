'use client';

import React from 'react';
import Link from '../lib/nav';
import { ChevronRight, Plus } from 'lucide-react';
import { useSession } from '../session/session';
import { useMeta } from '../shell/WorkspaceRoot';
import { Empty, ErrorBanner, Loading, PageHead, useApi } from '../ui';
import { BarList, TrendChart } from '../ui/charts';
import { formatUnit, type Unit } from '../lib/format';

interface Dashboard {
  kpis: { label: string; value: number; unit: Unit; module: string; hint?: string }[];
  flow: { label: string; module: string; value: number; unit: Unit; note: string; attention?: boolean }[];
  trend: { title: string; unit: Unit; series: { name: string; points: { date: string; value: number }[] }[] };
  breakdown: { title: string; unit: Unit; items: { label: string; value: number }[] };
  alerts: { level: 'warning' | 'critical'; text: string; module: string }[];
}

const QUICK = { steel: ['scrap_receipts', 'heats', 'dispatches'], garments: ['orders', 'sewing', 'inspections'], retail: ['sales', 'purchases', 'expenses'] };

export function DashboardPage() {
  const { user, tenant, can } = useSession();
  const meta = useMeta();
  const { data, error, reload } = useApi<Dashboard>('/workspace/dashboard');
  const currency = tenant!.currency;
  const quick = QUICK[meta.vertical]
    .map((key) => meta.modules.find((m) => m.key === key))
    .filter((m) => m && can(`${m.key}:create`));

  return (
    <>
      <PageHead title={`Welcome, ${user.name.split(' ')[0]}`} description={`${tenant!.name} today`}>
        {quick.map((m, i) => (
          <Link key={m!.key} className={`btn${i === 0 ? ' btn-primary' : ''}`} href={`/m/${m!.key}?new=1`}>
            <Plus size={16} /> {m!.singular}
          </Link>
        ))}
      </PageHead>

      {error && <ErrorBanner message={error.message} onRetry={reload} />}
      {!data && !error && <Loading />}
      {data && (
        <div className="stack">
          {data.flow.length > 0 && (
            <section className="panel" aria-labelledby="flow-title">
              <div className="panel-head">
                <h2 id="flow-title">Process line</h2>
                <span className="muted small">Select a stage to open its records</span>
              </div>
              <ol className="flow">
                {data.flow.map((stage) => (
                  <li key={stage.label} className={stage.attention ? 'attention' : ''}>
                    <Link href={`/m/${stage.module}`}>
                      <span className="flow-node" aria-hidden="true" />
                      <span className="flow-name">{stage.label}<small>{stage.note}</small></span>
                      <span className="flow-value">{formatUnit(stage.value, stage.unit, currency)}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {data.kpis.length > 0 && (
            <div className="kpis">
              {data.kpis.map((k) => (
                <Link className="kpi" key={k.label} href={`/m/${k.module}`} title={k.hint}>
                  <span>{k.label}</span>
                  <b>{formatUnit(k.value, k.unit, currency)}</b>
                </Link>
              ))}
            </div>
          )}

          <div className="split">
            {data.trend.series.length > 0 && (
              <section className="panel">
                <div className="panel-head"><h2>{data.trend.title}</h2></div>
                <div className="panel-body">
                  <TrendChart series={data.trend.series} unit={data.trend.unit} currency={currency} />
                </div>
              </section>
            )}
            <div className="stack">
              <section className="panel">
                <div className="panel-head"><h2>Needs attention</h2></div>
                {data.alerts.length === 0 ? (
                  <Empty title="All clear">Nothing is waiting on you right now.</Empty>
                ) : (
                  <ul className="alert-list">
                    {data.alerts.map((a) => (
                      <li key={a.text}>
                        <Link href={`/m/${a.module}`}>
                          <span className={`dot ${a.level}`} aria-label={a.level} />
                          <span className="grow">{a.text}</span>
                          <ChevronRight size={16} aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              {data.breakdown.items.length > 0 && (
                <section className="panel">
                  <div className="panel-head"><h2>{data.breakdown.title}</h2></div>
                  <div className="panel-body">
                    <BarList items={data.breakdown.items} unit={data.breakdown.unit} currency={currency} />
                  </div>
                </section>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
