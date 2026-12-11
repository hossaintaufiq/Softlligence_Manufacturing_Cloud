'use client';

import React, { useMemo, useState } from 'react';
import { api } from '../lib/api';
import type { ModuleMeta } from '../lib/types';
import { downloadCsv } from '../lib/format';
import { ErrorBanner, Field, Modal, useToast } from '../ui';

/** Paste rows copied from Excel or Google Sheets. */
export function ImportDialog({ module, onClose, onDone }: { module: ModuleMeta; onClose: () => void; onDone: () => void }) {
  const fields = module.fields.filter((f) => !f.computed && f.type !== 'lines');
  const toast = useToast();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const parsed = useMemo(() => {
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) return null;
    const delimiter = lines[0].includes('\t') ? '\t' : ',';
    const split = (line: string) => line.split(delimiter).map((c) => c.trim().replace(/^"(.*)"$/, '$1'));
    const header = split(lines[0]).map((h) => h.toLowerCase());
    const columns = header.map((h) => fields.find((f) => f.label.toLowerCase() === h || f.key === h));
    return {
      unknown: header.filter((_, i) => !columns[i]),
      rows: lines.slice(1).map((line) => {
        const cells = split(line);
        return Object.fromEntries(columns.flatMap((f, i) => (f ? [[f.key, cells[i] ?? '']] : [])));
      }),
    };
  }, [text, fields]);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await api(`/workspace/records/${module.key}/import`, { method: 'POST', body: { rows: parsed!.rows } });
      toast(`Imported ${parsed!.rows.length} rows`);
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal title={`Import ${module.label.toLowerCase()}`} onClose={onClose}>
      <div className="modal-body stack">
        {error && <ErrorBanner message={`${error} Nothing was imported.`} />}
        <p>Copy rows from your spreadsheet, including the header row, and paste them below. Dates use the form 2026-01-31.</p>
        <div>
          <button className="btn" onClick={() => downloadCsv(`${module.key}-template.csv`, fields.map((f) => f.label), [])}>
            Download column template
          </button>
        </div>
        <Field label="Pasted rows" help={`Columns: ${fields.map((f) => f.label + (f.required && !f.auto ? ' (required)' : '')).join(', ')}`}>
          {(p) => <textarea {...p} className="input" rows={8} value={text} onChange={(e) => setText(e.target.value)} />}
        </Field>
        {parsed && parsed.unknown.length > 0 && <div className="banner banner-warn">These columns will be ignored: {parsed.unknown.join(', ')}</div>}
      </div>
      <div className="modal-foot">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={!parsed || busy} onClick={submit}>
          {parsed ? `Import ${parsed.rows.length} rows` : 'Import'}
        </button>
      </div>
    </Modal>
  );
}
