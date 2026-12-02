'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { calculateTop3Slots, ParticipantData, TimeSlot } from '@/lib/matcher';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  ShieldAlert,
  Sparkles,
  UserPlus,
  Ban,
  Heart,
  RefreshCw,
  Trash2,
  LogIn,
} from 'lucide-react';

interface Meeting {
  id: string;
  title: string;
  duration_minutes: number;
  date_start: string;
  date_end: string;
  hour_start: number;
  hour_end: number;
  min_quorum: number;
  share_code: string;
}

interface ParticipantRow {
  id: string;
  meeting_id: string;
  name: string;
  email: string | null;
  role: 'indispensable' | 'opcional';
}

interface MarkRow {
  id: string;
  participant_id: string;
  slot_start: string;
  slot_end: string;
  mark_type: 'blocked' | 'preferred' | 'busy_calendar';
}

function getLocalOffsetString(): string {
  const offsetMin = -new Date().getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMin);
  const hh = String(Math.floor(absMin / 60)).padStart(2, '0');
  const mm = String(absMin % 60).padStart(2, '0');
  return `${sign}${hh}:${mm}`;
}

function buildOffsetIso(dayStr: string, hour: number): string {
  const offset = getLocalOffsetString();
  return `${dayStr}T${String(hour).padStart(2, '0')}:00:00${offset}`;
}

function toSlotComparisonKey(rawDateStr: string): string {
  if (!rawDateStr) return '';
  const d = new Date(rawDateStr);
  if (Number.isNaN(d.getTime())) return rawDateStr;
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:00`;
}

function MeetingRoomContent() {
  const params = useParams<{ code: string }>();
  const shareCode = params.code;

  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [participants, setParticipants] = useState<ParticipantRow[]>([]);
  const [marks, setMarks] = useState<MarkRow[]>([]);
  const [selectedParticipantId, setSelectedParticipantId] = useState<string>('');
  const [paintMode, setPaintMode] = useState<'blocked' | 'preferred'>('blocked');

  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<'indispensable' | 'opcional'>('opcional');

  const [provider, setProvider] = useState<'google' | 'outlook'>('google');
  const [accessToken, setAccessToken] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [actionError, setActionError] = useState('');

  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  const loadRoomData = async () => {
    setLoading(true);
    setActionError('');
    const { data: mData, error: mErr } = await supabase
      .from('meetings')
      .select('*')
      .eq('share_code', shareCode)
      .single();

    if (mErr) {
      setActionError(mErr.message);
    }

    if (mData) {
      setMeeting(mData);

      const { data: pData } = await supabase
        .from('participants')
        .select('*')
        .eq('meeting_id', mData.id)
        .order('created_at', { ascending: true });

      const list = pData || [];
      setParticipants(list);
      if (list.length > 0 && !selectedParticipantId) {
        setSelectedParticipantId(list[0].id);
      }

      if (list.length > 0) {
        const ids = list.map((p) => p.id);
        const { data: mkData } = await supabase
          .from('availability_marks')
          .select('*')
          .in('participant_id', ids);
        setMarks(mkData || []);
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    if (shareCode) loadRoomData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shareCode]);

  const handleAddParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meeting || !newName.trim()) return;
    setActionError('');

    const { data, error } = await supabase
      .from('participants')
      .insert({
        meeting_id: meeting.id,
        name: newName.trim(),
        role: newRole,
      })
      .select()
      .single();

    if (error) {
      setActionError(`Error al agregar participante: ${error.message}`);
      return;
    }

    if (data) {
      setParticipants((prev) => [...prev, data]);
      setSelectedParticipantId(data.id);
      setNewName('');
    }
  };

  const daysList = useMemo(() => {
    if (!meeting) return [];
    const days: string[] = [];
    const [sy, sm, sd] = meeting.date_start.split('-').map(Number);
    const [ey, em, ed] = meeting.date_end.split('-').map(Number);
    const cur = new Date(sy, sm - 1, sd);
    const end = new Date(ey, em - 1, ed);

    while (cur <= end) {
      const yyyy = cur.getFullYear();
      const mm = String(cur.getMonth() + 1).padStart(2, '0');
      const dd = String(cur.getDate()).padStart(2, '0');
      days.push(`${yyyy}-${mm}-${dd}`);
      cur.setDate(cur.getDate() + 1);
    }
    return days;
  }, [meeting]);

  const hoursList = useMemo(() => {
    if (!meeting) return [];
    const list: number[] = [];
    for (let h = meeting.hour_start; h < meeting.hour_end; h++) {
      list.push(h);
    }
    return list;
  }, [meeting]);

  const getCellKeys = (dayStr: string, hour: number) => {
    const compKey = `${dayStr}T${String(hour).padStart(2, '0')}:00`;
    const startIso = buildOffsetIso(dayStr, hour);
    const endIso = buildOffsetIso(dayStr, hour + 1);
    return { compKey, startIso, endIso };
  };

  const findMarkForCell = (participantId: string, compKey: string) => {
    return marks.find(
      (m) =>
        m.participant_id === participantId &&
        toSlotComparisonKey(m.slot_start) === compKey
    );
  };

  const handleToggleSlot = async (dayStr: string, hour: number) => {
    if (!selectedParticipantId) return;
    setActionError('');

    const { compKey, startIso, endIso } = getCellKeys(dayStr, hour);
    const existing = findMarkForCell(selectedParticipantId, compKey);

    if (existing) {
      const previousMarks = marks;
      setMarks((prev) => prev.filter((m) => m.id !== existing.id));

      const { error } = await supabase
        .from('availability_marks')
        .delete()
        .eq('id', existing.id);

      if (error) {
        setMarks(previousMarks);
        setActionError(`Error al limpiar marca: ${error.message}`);
      }
    } else {
      const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const optimisticMark: MarkRow = {
        id: tempId,
        participant_id: selectedParticipantId,
        slot_start: startIso,
        slot_end: endIso,
        mark_type: paintMode,
      };

      const previousMarks = marks;
      setMarks((prev) => [...prev, optimisticMark]);

      const { data, error } = await supabase
        .from('availability_marks')
        .insert({
          participant_id: selectedParticipantId,
          slot_start: startIso,
          slot_end: endIso,
          mark_type: paintMode,
        })
        .select()
        .single();

      if (error) {
        setMarks(previousMarks);
        setActionError(`Error al guardar marca: ${error.message}`);
        return;
      }

      if (data) {
        setMarks((prev) => prev.map((m) => (m.id === tempId ? data : m)));
      }
    }
  };

  const handleClearParticipantMarks = async () => {
    if (!selectedParticipantId) return;
    setActionError('');
    setSyncMessage('');

    const previousMarks = marks;
    setMarks((prev) => prev.filter((m) => m.participant_id !== selectedParticipantId));

    const { error } = await supabase
      .from('availability_marks')
      .delete()
      .eq('participant_id', selectedParticipantId);

    if (error) {
      setMarks(previousMarks);
      setActionError(`Error al limpiar marcas: ${error.message}`);
    }
  };

  const saveBusyIntervals = async (
    intervals: { start: string; end: string }[]
  ) => {
    if (!meeting || !selectedParticipantId) return 0;

    const toInsert: {
      participant_id: string;
      slot_start: string;
      slot_end: string;
      mark_type: 'busy_calendar';
    }[] = [];

    for (const dayStr of daysList) {
      for (const hour of hoursList) {
        const { compKey, startIso, endIso } = getCellKeys(dayStr, hour);
        const slotStartMs = new Date(startIso).getTime();
        const slotEndMs = new Date(endIso).getTime();

        const isBusy = intervals.some((b) => {
          const bStart = new Date(b.start).getTime();
          const bEnd = new Date(b.end).getTime();
          return slotStartMs < bEnd && slotEndMs > bStart;
        });

        const alreadyMarked = Boolean(
          findMarkForCell(selectedParticipantId, compKey)
        );

        if (isBusy && !alreadyMarked) {
          toInsert.push({
            participant_id: selectedParticipantId,
            slot_start: startIso,
            slot_end: endIso,
            mark_type: 'busy_calendar',
          });
        }
      }
    }

    if (toInsert.length > 0) {
      const { data, error } = await supabase
        .from('availability_marks')
        .insert(toInsert)
        .select();
      if (error) {
        setActionError(`Error al guardar evento de calendario: ${error.message}`);
        return 0;
      }
      if (data) {
        setMarks((prev) => [...prev, ...data]);
      }
    }

    return toInsert.length;
  };

  const syncWithToken = async (tokenToUse: string, targetProvider: 'google' | 'outlook') => {
    if (!meeting || !selectedParticipantId) return;
    setSyncing(true);
    setSyncMessage('');
    setActionError('');

    try {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const timeMin = new Date(`${meeting.date_start}T00:00:00`).toISOString();
      const timeMax = new Date(`${meeting.date_end}T23:59:59`).toISOString();

      const endpoint =
        targetProvider === 'google'
          ? '/api/calendar/google'
          : '/api/calendar/outlook';

      const payload =
        targetProvider === 'google'
          ? { accessToken: tokenToUse.trim(), timeMin, timeMax, timeZone }
          : {
              accessToken: tokenToUse.trim(),
              startDateTime: timeMin,
              endDateTime: timeMax,
              timeZone,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const result = await res.json();
      if (!res.ok) {
        throw new Error(result.error || 'Error al sincronizar calendario.');
      }

      const added = await saveBusyIntervals(result.busySlots || []);
      setSyncMessage(
        added > 0
          ? `Se marcaron ${added} bloque(s) como Ocupado Cal.`
          : 'No se encontraron nuevos choques en el rango de la reunión.'
      );
    } catch (err: any) {
      setSyncMessage(err?.message || 'Error al importar eventos.');
    } finally {
      setSyncing(false);
    }
  };

  // Abre flujo OAuth implícito en ventana emergente para obtener access_token
  const handleOAuthConnect = (targetProvider: 'google' | 'outlook') => {
    setProvider(targetProvider);
    setSyncMessage('');

    const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    const msClientId = process.env.NEXT_PUBLIC_MICROSOFT_CLIENT_ID;
    const redirectUri =
      typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

    if (targetProvider === 'google' && !googleClientId) {
      setSyncMessage(
        'Falta NEXT_PUBLIC_GOOGLE_CLIENT_ID en .env.local. Pega un token abajo o usa Evento demo.'
      );
      return;
    }

    if (targetProvider === 'outlook' && !msClientId) {
      setSyncMessage(
        'Falta NEXT_PUBLIC_MICROSOFT_CLIENT_ID en .env.local. Pega un token abajo o usa Evento demo.'
      );
      return;
    }

    const authUrl =
      targetProvider === 'google'
        ? `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(
            googleClientId!
          )}&redirect_uri=${encodeURIComponent(
            redirectUri
          )}&response_type=token&scope=${encodeURIComponent(
            'https://www.googleapis.com/auth/calendar.readonly'
          )}&prompt=consent`
        : `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=${encodeURIComponent(
            msClientId!
          )}&redirect_uri=${encodeURIComponent(
            redirectUri
          )}&response_type=token&scope=${encodeURIComponent(
            'https://graph.microsoft.com/Calendars.Read'
          )}&prompt=consent`;

    const popup = window.open(
      authUrl,
      'oauth_calendar_popup',
      'width=520,height=640'
    );

    if (!popup) {
      setSyncMessage('Permite las ventanas emergentes en tu navegador para conectar.');
      return;
    }

    const timer = window.setInterval(() => {
      try {
        if (popup.closed) {
          window.clearInterval(timer);
          return;
        }
        if (popup.location.origin === window.location.origin && popup.location.hash) {
          const hashParams = new URLSearchParams(popup.location.hash.slice(1));
          const token = hashParams.get('access_token');
          popup.close();
          window.clearInterval(timer);

          if (token) {
            setAccessToken(token);
            syncWithToken(token, targetProvider);
          } else {
            setSyncMessage('No se obtuvo el token de acceso.');
          }
        }
      } catch {
        // Mientras el usuario está en accounts.google.com o login.microsoftonline.com
      }
    }, 400);
  };

  const handleSyncCalendar = async (useDemoData = false) => {
    if (!meeting || !selectedParticipantId) return;

    if (useDemoData) {
      setSyncing(true);
      setSyncMessage('');
      const demo =
        daysList.length > 0 && hoursList.length > 0
          ? [getCellKeys(daysList[0], hoursList[0])]
          : [];
      const added = await saveBusyIntervals(
        demo.map((d) => ({ start: d.startIso, end: d.endIso }))
      );
      setSyncMessage(
        added > 0
          ? `Se marcaron ${added} bloque(s) como Ocupado Cal.`
          : 'No se encontraron nuevos choques o ya estaban marcados.'
      );
      setSyncing(false);
      return;
    }

    if (!accessToken.trim()) {
      setSyncMessage('Conecta con Google/Outlook, pega un Access Token o usa "Evento demo".');
      return;
    }

    await syncWithToken(accessToken, provider);
  };

  const top3Options = useMemo(() => {
    if (!meeting) return [];

    const mappedParticipants: ParticipantData[] = participants.map((p) => {
      const pMarks = marks.filter((m) => m.participant_id === p.id);
      const blocked: TimeSlot[] = pMarks
        .filter((m) => m.mark_type === 'blocked' || m.mark_type === 'busy_calendar')
        .map((m) => {
          const start = new Date(m.slot_start);
          return {
            start,
            end: new Date(start.getTime() + 60 * 60 * 1000),
          };
        });

      const preferred: TimeSlot[] = pMarks
        .filter((m) => m.mark_type === 'preferred')
        .map((m) => {
          const start = new Date(m.slot_start);
          return {
            start,
            end: new Date(start.getTime() + 60 * 60 * 1000),
          };
        });

      return {
        id: p.id,
        name: p.name,
        role: p.role,
        blocked,
        preferred,
      };
    });

    return calculateTop3Slots(
      meeting.date_start,
      meeting.date_end,
      meeting.hour_start,
      meeting.hour_end,
      meeting.duration_minutes,
      meeting.min_quorum,
      mappedParticipants
    );
  }, [meeting, participants, marks]);

  const copyShareLink = () => {
    if (typeof window === 'undefined') return;
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-600">
        Cargando sala de reunión...
      </main>
    );
  }

  if (!meeting) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-600">
        Reunión no encontrada. Verifica el enlace compartido.
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 py-8 px-4 text-slate-800">
      <div className="max-w-6xl mx-auto space-y-6">
        {actionError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
            {actionError}
          </div>
        )}

        <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4 shadow-sm">
          <div>
            <div className="flex items-center gap-2 text-indigo-600 text-xs font-semibold uppercase tracking-wider mb-1">
              <Calendar className="w-4 h-4" /> Sala de Coincidencia
            </div>
            <h1 className="text-2xl font-bold text-slate-900">{meeting.title}</h1>
            <p className="text-sm text-slate-500 mt-1 flex flex-wrap items-center gap-3">
              <span>
                Rango: <strong>{meeting.date_start}</strong> a <strong>{meeting.date_end}</strong>
              </span>
              <span>•</span>
              <span>
                Duración: <strong>{meeting.duration_minutes} min</strong>
              </span>
              <span>•</span>
              <span>
                Quórum mínimo: <strong>{meeting.min_quorum}</strong>
              </span>
            </p>
          </div>

          <button
            onClick={copyShareLink}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-sm font-medium transition self-start md:self-auto"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" /> Enlace copiado
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-slate-500" /> Copiar enlace
              </>
            )}
          </button>
        </div>

        <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <Sparkles className="w-5 h-5 text-amber-500" />
            <h2 className="text-lg font-bold text-slate-900">
              Top 3 Opciones Recomendadas
            </h2>
          </div>

          {participants.length === 0 ? (
            <p className="text-sm text-slate-500">
              Agrega al menos un participante para calcular las mejores coincidencias.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {top3Options.map((opt, idx) => {
                const isBestFirst = idx === 0 && opt.meetsQuorum;
                return (
                  <div
                    key={idx}
                    className={`rounded-xl border p-4 transition ${
                      isBestFirst
                        ? 'border-emerald-500 bg-emerald-50/50 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 bg-slate-50/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                        Opción #{idx + 1}
                      </span>
                      {opt.meetsQuorum ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {idx === 0 ? 'Más próxima con quórum' : 'Cumple quórum'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800">
                          <ShieldAlert className="w-3.5 h-3.5" /> Quórum incompleto
                        </span>
                      )}
                    </div>

                    <div className="text-base font-bold text-slate-900">
                      {opt.start.toLocaleDateString('es-PE', {
                        weekday: 'short',
                        day: '2-digit',
                        month: 'short',
                      })}
                    </div>
                    <div className="text-sm font-medium text-indigo-700 flex items-center gap-1 mt-0.5">
                      <Clock className="w-4 h-4" />
                      {opt.start.toLocaleTimeString('es-PE', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      -{' '}
                      {opt.end.toLocaleTimeString('es-PE', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>

                    <div className="mt-3 pt-3 border-t border-slate-200/80 text-xs text-slate-600 space-y-1">
                      <div>
                        Disponibles: <strong>{opt.availableCount}</strong> de{' '}
                        <strong>{opt.totalParticipants}</strong>
                      </div>
                      <div>
                        Indispensables:{' '}
                        <strong>
                          {opt.indispensablesPresent}/{opt.totalIndispensables}
                        </strong>
                      </div>
                      {opt.missingNames.length > 0 && (
                        <div className="text-rose-600">
                          No pueden: {opt.missingNames.join(', ')}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-6 h-fit">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 mb-2">
                  1. Selecciona o agrega participante
                </h3>

                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {participants.map((p) => {
                    const active = p.id === selectedParticipantId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedParticipantId(p.id)}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left text-sm transition ${
                          active
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-medium'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <span className="truncate">{p.name}</span>
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${
                            p.role === 'indispensable'
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {p.role === 'indispensable' ? 'Indispensable' : 'Opcional'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <form onSubmit={handleAddParticipant} className="pt-4 border-t border-slate-200 space-y-2.5">
                <div className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                  <UserPlus className="w-3.5 h-3.5" /> Unirse a la sala
                </div>
                <input
                  type="text"
                  placeholder="Tu nombre"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
                <div className="flex gap-2">
                  <select
                    value={newRole}
                    onChange={(e) =>
                      setNewRole(e.target.value as 'indispensable' | 'opcional')
                    }
                    className="flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm bg-white"
                  >
                    <option value="opcional">Opcional</option>
                    <option value="indispensable">Indispensable</option>
                  </select>
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium"
                  >
                    Agregar
                  </button>
                </div>
              </form>
            </div>

            {selectedParticipantId && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <RefreshCw className="w-4 h-4 text-indigo-600" />
                  Importar eventos ocupados
                </h3>
                <p className="text-xs text-slate-500">
                  Conecta tu cuenta o usa un token para importar bloques ocupados.
                </p>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleOAuthConnect('google')}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold border border-slate-300 hover:bg-slate-50 text-slate-800"
                  >
                    <LogIn className="w-3.5 h-3.5 text-indigo-600" /> Conectar Google
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOAuthConnect('outlook')}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold border border-slate-300 hover:bg-slate-50 text-slate-800"
                  >
                    <LogIn className="w-3.5 h-3.5 text-sky-600" /> Conectar Outlook
                  </button>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setProvider('google')}
                    className={`flex-1 py-1 px-2 rounded-lg text-[11px] font-semibold border ${
                      provider === 'google'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    API Google
                  </button>
                  <button
                    type="button"
                    onClick={() => setProvider('outlook')}
                    className={`flex-1 py-1 px-2 rounded-lg text-[11px] font-semibold border ${
                      provider === 'outlook'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    API Outlook
                  </button>
                </div>

                <input
                  type="password"
                  placeholder="Access Token OAuth (opcional para demo)"
                  value={accessToken}
                  onChange={(e) => setAccessToken(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => handleSyncCalendar(false)}
                    className="flex-1 py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {syncing ? 'Leyendo...' : 'Sincronizar'}
                  </button>
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => handleSyncCalendar(true)}
                    className="py-2 px-3 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium disabled:opacity-50"
                  >
                    Evento demo
                  </button>
                </div>

                {syncMessage && (
                  <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    {syncMessage}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  2. Marca tus días bloqueados o libres preferidos
                </h3>
                <p className="text-xs text-slate-500">
                  Haz clic en cada bloque horario para alternar. Vuelve a cliclear para limpiar.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPaintMode('blocked')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                    paintMode === 'blocked'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
                >
                  <Ban className="w-3.5 h-3.5" /> No puedo (Bloqueado)
                </button>
                <button
                  type="button"
                  onClick={() => setPaintMode('preferred')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                    paintMode === 'preferred'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  <Heart className="w-3.5 h-3.5" /> Libre preferido
                </button>
                {selectedParticipantId && (
                  <button
                    type="button"
                    onClick={handleClearParticipantMarks}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 text-slate-600 hover:bg-slate-50"
                    title="Limpiar marcas de este participante"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Limpiar
                  </button>
                )}
              </div>
            </div>

            {!selectedParticipantId ? (
              <div className="text-sm text-slate-500 py-10 text-center">
                Agrega o selecciona un participante para marcar disponibilidad.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr>
                      <th className="p-2 border border-slate-200 bg-slate-50 text-left font-semibold text-slate-600">
                        Hora
                      </th>
                      {daysList.map((day) => (
                        <th
                          key={day}
                          className="p-2 border border-slate-200 bg-slate-50 font-semibold text-slate-700 min-w-[92px]"
                        >
                          {day}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {hoursList.map((hour) => (
                      <tr key={hour}>
                        <td className="p-2 border border-slate-200 font-medium text-slate-600 whitespace-nowrap">
                          {String(hour).padStart(2, '0')}:00
                        </td>
                        {daysList.map((day) => {
                          const { compKey } = getCellKeys(day, hour);
                          const mark = findMarkForCell(
                            selectedParticipantId,
                            compKey
                          );

                          let cellClass =
                            'bg-white hover:bg-slate-100 text-slate-400';
                          let label = 'Libre';

                          if (
                            mark?.mark_type === 'blocked' ||
                            mark?.mark_type === 'busy_calendar'
                          ) {
                            cellClass =
                              'bg-rose-100 hover:bg-rose-200 text-rose-800 font-semibold';
                            label =
                              mark.mark_type === 'busy_calendar'
                                ? 'Ocupado Cal'
                                : 'Bloqueado';
                          } else if (mark?.mark_type === 'preferred') {
                            cellClass =
                              'bg-emerald-100 hover:bg-emerald-200 text-emerald-800 font-semibold';
                            label = 'Preferido';
                          }

                          return (
                            <td
                              key={`${day}-${hour}`}
                              onClick={() => handleToggleSlot(day, hour)}
                              className={`p-2 border border-slate-200 text-center cursor-pointer select-none transition ${cellClass}`}
                            >
                              {label}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

export default function MeetingRoomPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-600">
          Cargando sala de reunión...
        </main>
      }
    >
      <MeetingRoomContent />
    </Suspense>
  );
}