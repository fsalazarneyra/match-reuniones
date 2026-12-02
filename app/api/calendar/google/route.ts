import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const { accessToken, timeMin, timeMax, timeZone = 'UTC' } = await req.json();

    if (!accessToken || !timeMin || !timeMax) {
      return NextResponse.json(
        { error: 'Faltan accessToken, timeMin o timeMax.' },
        { status: 400 }
      );
    }

    const response = await fetch('https://www.googleapis.com/calendar/v3/freeBusy', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        timeMin,
        timeMax,
        timeZone,
        items: [{ id: 'primary' }],
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: data?.error?.message || 'Error consultando Google Calendar.' },
        { status: response.status }
      );
    }

    const busySlots = data?.calendars?.primary?.busy || [];
    return NextResponse.json({ busySlots });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Error interno en Google Calendar.' },
      { status: 500 }
    );
  }
}