export interface TimeSlot {
  start: Date;
  end: Date;
}

export interface ParticipantData {
  id: string;
  name: string;
  role: 'indispensable' | 'opcional';
  blocked: TimeSlot[];   // Días/horas que NO puede + eventos ocupados de Calendar/Outlook
  preferred: TimeSlot[]; // Fechas/horas libres preferidas
}

export interface SuggestedSlot {
  start: Date;
  end: Date;
  availableCount: number;
  totalParticipants: number;
  indispensablesPresent: number;
  totalIndispensables: number;
  meetsQuorum: boolean;
  preferenceScore: number;
  missingNames: string[];
}

function overlaps(a: TimeSlot, b: TimeSlot): boolean {
  return a.start < b.end && a.end > b.start;
}

export function calculateTop3Slots(
  dateStartStr: string,
  dateEndStr: string,
  hourStart: number,
  hourEnd: number,
  durationMinutes: number,
  minQuorum: number,
  participants: ParticipantData[]
): SuggestedSlot[] {
  const candidates: SuggestedSlot[] = [];
  const stepMs = 30 * 60 * 1000; // Evalúa en bloques cada 30 minutos
  const durationMs = durationMinutes * 60 * 1000;
  const totalIndispensables = participants.filter((p) => p.role === 'indispensable').length;

  const startRange = new Date(`${dateStartStr}T00:00:00`);
  const endRange = new Date(`${dateEndStr}T23:59:59`);

  let cursor = new Date(startRange);

  while (cursor.getTime() + durationMs <= endRange.getTime()) {
    const slotEnd = new Date(cursor.getTime() + durationMs);
    const startH = cursor.getHours() + cursor.getMinutes() / 60;
    const endH = slotEnd.getHours() + slotEnd.getMinutes() / 60;

    // Validar que el bloque completo esté dentro del horario permitido en el mismo día
    const sameDay =
      cursor.getFullYear() === slotEnd.getFullYear() &&
      cursor.getMonth() === slotEnd.getMonth() &&
      cursor.getDate() === slotEnd.getDate();

    if (sameDay && startH >= hourStart && endH <= hourEnd) {
      const slot: TimeSlot = { start: new Date(cursor), end: slotEnd };
      let availableCount = 0;
      let indispensablesPresent = 0;
      let preferenceScore = 0;
      const missingNames: string[] = [];

      for (const p of participants) {
        const isBlocked = p.blocked.some((b) => overlaps(slot, b));
        if (!isBlocked) {
          availableCount++;
          if (p.role === 'indispensable') indispensablesPresent++;
          if (p.preferred.some((pref) => overlaps(slot, pref))) {
            preferenceScore += 10;
          }
        } else {
          missingNames.push(p.name);
        }
      }

      const meetsQuorum =
        participants.length > 0 &&
        indispensablesPresent === totalIndispensables &&
        availableCount >= minQuorum;

      candidates.push({
        start: slot.start,
        end: slot.end,
        availableCount,
        totalParticipants: participants.length,
        indispensablesPresent,
        totalIndispensables,
        meetsQuorum,
        preferenceScore,
        missingNames,
      });
    }

    cursor = new Date(cursor.getTime() + stepMs);
  }

  // Regla de ordenamiento:
  // 1. Primero los que cumplen quórum (y todos los indispensables)
  // 2. Entre los que cumplen quórum, la fecha MÁS PRÓXIMA primero
  // 3. Desempate por indispensables presentes, total de asistentes y horarios preferidos
  candidates.sort((a, b) => {
    if (a.meetsQuorum !== b.meetsQuorum) return a.meetsQuorum ? -1 : 1;
    if (a.meetsQuorum && b.meetsQuorum) {
      const diff = a.start.getTime() - b.start.getTime();
      if (diff !== 0) return diff;
    }
    if (b.indispensablesPresent !== a.indispensablesPresent) {
      return b.indispensablesPresent - a.indispensablesPresent;
    }
    if (b.availableCount !== a.availableCount) {
      return b.availableCount - a.availableCount;
    }
    if (b.preferenceScore !== a.preferenceScore) {
      return b.preferenceScore - a.preferenceScore;
    }
    return a.start.getTime() - b.start.getTime();
  });

  // Seleccionar Top 3 sin solapar horarios idénticos
  const top3: SuggestedSlot[] = [];
  for (const cand of candidates) {
    const overlapsSelected = top3.some(
      (sel) => Math.abs(sel.start.getTime() - cand.start.getTime()) < durationMs
    );
    if (!overlapsSelected) {
      top3.push(cand);
    }
    if (top3.length === 3) break;
  }

  return top3;
}