'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { Modal } from '../ui';
import { can as canDo } from './can';

export interface SessionData {
  user: { id: string; name: string; email: string; phone: string; roleName: string };
  tenant: { id: string; name: string; vertical: 'steel' | 'garments' | 'retail'; plan: string; status: string; currency: string } | null;
  permissions: string[];
  expiresAt: number;
  serverTime: number;
}

interface SessionContextValue extends SessionData {
  portal: 'workspace' | 'platform';
  can: (permission: string) => boolean;
  signOut: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside a signed-in app');
  return value;
}

export function SessionProvider({ data, portal, signOut, onExpired, children }: {
  data: SessionData; portal: 'workspace' | 'platform'; signOut: () => void; onExpired: () => void; children: React.ReactNode;
}) {
  return (
    <SessionContext.Provider value={{ ...data, portal, signOut, can: (p) => canDo(data.permissions, p) }}>
      <ExpiryContext.Provider value={useCountdown(data, onExpired)}>
        {children}
        <ExpiryWarning signOut={signOut} />
      </ExpiryContext.Provider>
    </SessionContext.Provider>
  );
}

const ExpiryContext = createContext(Number.POSITIVE_INFINITY);

/** Seconds left. Uses the server clock so a wrong device clock does not matter. */
function useCountdown(data: SessionData, onExpired: () => void) {
  const [offset] = useState(() => data.serverTime - Date.now());
  const remaining = () => Math.max(0, Math.round((data.expiresAt - (Date.now() + offset)) / 1000));
  const [seconds, setSeconds] = useState(remaining);
  useEffect(() => {
    const tick = () => {
      const left = remaining();
      setSeconds(left);
      if (left === 0) onExpired();
    };
    const timer = setInterval(tick, 1000);
    // Timers pause on sleeping phones; check again when the tab returns.
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.expiresAt]);
  return seconds;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function SessionTimer() {
  const seconds = useContext(ExpiryContext);
  return (
    <span className={`timer${seconds <= 300 ? ' low' : ''}`} title="Time left before you need to sign in again">
      <Clock size={14} aria-hidden="true" />
      <span className="sr-only">Session ends in </span>
      {clock(seconds)}
    </span>
  );
}

function ExpiryWarning({ signOut }: { signOut: () => void }) {
  const seconds = useContext(ExpiryContext);
  const [dismissed, setDismissed] = useState(false);
  if (seconds > 120 || seconds === 0 || dismissed) return null;
  return (
    <Modal title="Your session is about to end" onClose={() => setDismissed(true)}>
      <div className="modal-body">
        <p>For security, each sign-in lasts 30 minutes. Save your work now. You will be asked to sign in again in <b className="num">{clock(seconds)}</b>.</p>
      </div>
      <div className="modal-foot">
        <button className="btn" onClick={signOut}>Sign out now</button>
        <button className="btn btn-primary" onClick={() => setDismissed(true)}>Keep working</button>
      </div>
    </Modal>
  );
}
