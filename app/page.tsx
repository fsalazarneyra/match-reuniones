'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { Calendar, Clock, Users, Plus, Trash2, ArrowRight } from 'lucide-react';

interface InitialParticipant {
  name: string;
  email: string;
  role: 'indispensable' | 'opcional';
}

export default function HomePage() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [dateStart, setDateStart] = useState('');
  const [dateEnd, setDateEnd] = useState('');
  const [hourStart, setHourStart] = useState(9);
  const [hourEnd, setHourEnd] = useState(18);
  const [minQuorum, setMinQuorum] = useState(2);

  const [participants, setParticipants] = useState<InitialParticipant[]>([
    { name: '', email: '', role: 'indispensable' },
  ]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const addParticipantRow = () => {
    setParticipants([...participants, { name: '', email: '', role: 'opcional' }]);
  };

  const removeParticipantRow = (index: number) => {
    setParticipants(participants.filter((_, i) => i !== index));
  };

  const updateParticipant = (
    index: number,
    field: keyof InitialParticipant,
    value: string
  ) => {
    const updated = [...participants];
    updated[index] = { ...updated[index], [field]: value };
    setParticipants(updated);
  };

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!title || !dateStart || !dateEnd) {
      setError('Completa el título y el rango de fechas.');
      return;
    }
    if (dateEnd < dateStart) {
      setError('La fecha final no puede ser menor a la inicial.');
      return;
    }
    if (hourEnd <= hourStart) {
      setError('La hora final debe ser mayor a la hora inicial.');
      return;
    }

    setLoading(true);
    try {
      const shareCode = Math.random().toString(36).substring(2, 9);

      const { data: meeting, error: meetingError } = await supabase
        .from('meetings')
        .insert({
          title,
          duration_minutes: durationMinutes,
          date_start: dateStart,
          date_end: dateEnd,
          hour_start: hourStart,
          hour_end: hourEnd,
          min_quorum: minQuorum,
          share_code: shareCode,
        })
        .select()
        .single();

      if (meetingError) throw meetingError;

      const validParticipants = participants.filter((p) => p.name.trim() !== '');
      if (validParticipants.length > 0) {
        const { error: partError } = await supabase.from('participants').insert(
          validParticipants.map((p) => ({
            meeting_id: meeting.id,
            name: p.name.trim(),
            email: p.email.trim() || null,
            role: p.role,
          }))
        );
        if (partError) throw partError;
      }

      router.push(`/reunion/${shareCode}`);
    } catch (err: any) {
      setError(err.message || 'Error al crear la reunión.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 py-10 px-4 text-slate-800">
      <div className="max-w-2xl mx-auto bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
        <div className="flex items-center gap-3 mb-2">
          <div className="p-2.5 bg-indigo-600 text-white rounded-xl">
            <Calendar className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            Nueva Reunión Inteligente
          </h1>
        </div>
        <p className="text-slate-500 text-sm mb-8">
          Define el rango de fechas, el quórum mínimo y los roles. Luego comparte el enlace para cruzar disponibilidades.
        </p>

        {error && (
          <div className="mb-6 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleCreateMeeting} className="space-y-6">
          {/* Título y duración */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-sm font-medium mb-1">
                Título de la reunión *
              </label>
              <input
                type="text"
                placeholder="Ej. Comité de Proyecto / Reunión Mensual"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">Duración</label>
              <select
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value={30}>30 minutos</option>
                <option value={45}>45 minutos</option>
                <option value={60}>1 hora</option>
                <option value={90}>1 hora 30 min</option>
                <option value={120}>2 horas</option>
              </select>
            </div>
          </div>

          {/* Rango de fechas */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Fecha desde *</label>
              <input
                type="date"
                value={dateStart}
                onChange={(e) => setDateStart(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Fecha hasta *</label>
              <input
                type="date"
                value={dateEnd}
                onChange={(e) => setDateEnd(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />
            </div>
          </div>

          {/* Horario hábil y Quórum */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="flex items-center gap-1.5 text-sm font-medium mb-1">
                <Clock className="w-4 h-4 text-slate-400" /> Hora inicio
              </label>
              <select
                value={hourStart}
                onChange={(e) => setHourStart(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-sm font-medium mb-1">
                <Clock className="w-4 h-4 text-slate-400" /> Hora fin
              </label>
              <select
                value={hourEnd}
                onChange={(e) => setHourEnd(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {Array.from({ length: 24 }, (_, i) => i + 1).map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-sm font-medium mb-1">
                <Users className="w-4 h-4 text-slate-400" /> Quórum mínimo
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={minQuorum}
                onChange={(e) => setMinQuorum(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Participantes iniciales y roles */}
          <div className="border-t border-slate-200 pt-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Participantes pre-registrados (opcional)
                </h2>
                <p className="text-xs text-slate-500">
                  Cualquier persona adicional podrá unirse con el enlace compartido.
                </p>
              </div>
              <button
                type="button"
                onClick={addParticipantRow}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
              >
                <Plus className="w-4 h-4" /> Agregar persona
              </button>
            </div>

            <div className="space-y-2.5">
              {participants.map((p, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    placeholder="Nombre"
                    value={p.name}
                    onChange={(e) => updateParticipant(idx, 'name', e.target.value)}
                    className="col-span-4 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                  />
                  <input
                    type="email"
                    placeholder="Correo (opcional)"
                    value={p.email}
                    onChange={(e) => updateParticipant(idx, 'email', e.target.value)}
                    className="col-span-4 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                  />
                  <select
                    value={p.role}
                    onChange={(e) =>
                      updateParticipant(
                        idx,
                        'role',
                        e.target.value as 'indispensable' | 'opcional'
                      )
                    }
                    className="col-span-3 rounded-lg border border-slate-300 px-2 py-1.5 text-sm bg-white"
                  >
                    <option value="indispensable">Indispensable</option>
                    <option value="opcional">Opcional</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => removeParticipantRow(idx)}
                    className="col-span-1 flex justify-center text-slate-400 hover:text-red-500"
                    title="Quitar"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2.5 px-4 rounded-xl transition disabled:opacity-50"
          >
            {loading ? 'Creando sala...' : 'Crear reunión y generar enlace'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </main>
  );
}