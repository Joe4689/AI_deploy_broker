import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { nowIso } from '@/core/logic/clock';
import { addMinutes, parse } from '@/core/logic/dates';

/**
 * App-wide overlays: Copilot panel, Log call drawer, Book visit modal, New lead modal.
 * Also tracks calls: tapping Call stores `callStartedAt`; when the tab becomes visible again
 * (the broker came back from the dialer) the Log call drawer opens, prefilled.
 */

export interface LogCallState {
  leadId: string | null;
  startedAt: string | null;
  /** Real elapsed ms between leaving and coming back. */
  awayMs: number | null;
}

export interface BookVisitState {
  leadId: string;
  unitId?: string;
  weekday?: number;
  hour?: number;
}

interface OverlayValue {
  copilotOpen: boolean;
  openCopilot: () => void;
  closeCopilot: () => void;
  logCall: LogCallState | null;
  openLogCall: (leadId: string | null) => void;
  closeLogCall: () => void;
  startCall: (leadId: string, phone: string) => void;
  activeCall: { leadId: string; startedAt: string } | null;
  finishCall: () => void;
  bookVisit: BookVisitState | null;
  openBookVisit: (state: BookVisitState) => void;
  closeBookVisit: () => void;
  newLeadOpen: boolean;
  setNewLeadOpen: (open: boolean) => void;
  /** Draft Copilot handed to a lead's composer (inserted, never sent). */
  pendingInsert: { leadId: string; body: string; nonce: number } | null;
  insertDraft: (leadId: string, body: string) => void;
}

const OverlayContext = createContext<OverlayValue | null>(null);
const CALL_KEY = 'brokeriq.activeCall';

interface StoredCall {
  leadId: string;
  startedAt: string;
  realStart: number;
}

function readCall(): StoredCall | null {
  try {
    const raw = window.sessionStorage.getItem(CALL_KEY);
    return raw ? (JSON.parse(raw) as StoredCall) : null;
  } catch {
    return null;
  }
}

function writeCall(call: StoredCall | null) {
  try {
    if (call) window.sessionStorage.setItem(CALL_KEY, JSON.stringify(call));
    else window.sessionStorage.removeItem(CALL_KEY);
  } catch {
    // ignore
  }
}

export function OverlayProvider({ children }: { children: ReactNode }) {
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [logCall, setLogCall] = useState<LogCallState | null>(null);
  const [bookVisit, setBookVisit] = useState<BookVisitState | null>(null);
  const [newLeadOpen, setNewLeadOpen] = useState(false);
  const [activeCall, setActiveCall] = useState<StoredCall | null>(() => readCall());
  const [pendingInsert, setPendingInsert] = useState<OverlayValue['pendingInsert']>(null);
  const hiddenSinceCall = useRef(false);

  const finishCall = useCallback(() => {
    const call = readCall();
    if (!call) return;
    const awayMs = Date.now() - call.realStart;
    writeCall(null);
    setActiveCall(null);
    hiddenSinceCall.current = false;
    setLogCall({ leadId: call.leadId, startedAt: call.startedAt, awayMs });
  }, []);

  // Web: the dialer hides the tab; coming back fires visibilitychange. Native would use AppState.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && readCall()) hiddenSinceCall.current = true;
      if (document.visibilityState === 'visible' && hiddenSinceCall.current) finishCall();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [finishCall]);

  const startCall = useCallback((leadId: string, phone: string) => {
    const call: StoredCall = { leadId, startedAt: nowIso(), realStart: Date.now() };
    writeCall(call);
    setActiveCall(call);
    hiddenSinceCall.current = false;
    const link = document.createElement('a');
    link.href = `tel:${phone}`;
    link.rel = 'noopener';
    link.click();
  }, []);

  const value = useMemo<OverlayValue>(
    () => ({
      copilotOpen,
      openCopilot: () => setCopilotOpen(true),
      closeCopilot: () => setCopilotOpen(false),
      logCall,
      openLogCall: (leadId) => setLogCall({ leadId, startedAt: null, awayMs: null }),
      closeLogCall: () => setLogCall(null),
      startCall,
      activeCall: activeCall ? { leadId: activeCall.leadId, startedAt: activeCall.startedAt } : null,
      finishCall,
      bookVisit,
      openBookVisit: setBookVisit,
      closeBookVisit: () => setBookVisit(null),
      newLeadOpen,
      setNewLeadOpen,
      pendingInsert,
      insertDraft: (leadId, body) => setPendingInsert({ leadId, body, nonce: Date.now() }),
    }),
    [copilotOpen, logCall, startCall, activeCall, finishCall, bookVisit, newLeadOpen, pendingInsert],
  );
  return <OverlayContext.Provider value={value}>{children}</OverlayContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useOverlays(): OverlayValue {
  const value = useContext(OverlayContext);
  if (!value) throw new Error('useOverlays must be used inside OverlayProvider');
  return value;
}

/** "Came back at" time for the call log header: start + time away. */
// eslint-disable-next-line react-refresh/only-export-components
export function backAt(startedAt: string, awayMs: number): Date {
  return addMinutes(parse(startedAt), Math.max(1, Math.round(awayMs / 60_000)));
}

