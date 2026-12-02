import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const { accessToken, startDateTime, endDateTime, timeZone = 'UTC' } =
      await req.json();

    if (!accessToken || !startDateTime || !endDateTime) {
      return NextResponse.json(
        { error: 'Faltan accessToken, startDateTime o endDateTime.' },
        { status: 400 }
      );
    }

    const response = await fetch(
      'https://graph.microsoft.com/v1.0/me/calendar/getSchedule',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          Prefer: `outlook.timezone="${timeZone}"`,
        },
        body: JSON.stringify({
          schedules: ['me'],
          startTime: { dateTime: startDateTime, timeZone },
          endTime: { dateTime: endDateTime, timeZone },
          availabilityViewInterval: 60,
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: data?.error?.message || 'Error consultando Microsoft Outlook.' },
        { status: response.status }
      );
    }

    const scheduleItems = data?.value?.[0]?.scheduleItems || [];
    const busySlots = scheduleItems
      .filter((item: any) => item.status && item.status !== 'free')
      .map((item: any) => ({
        start: item.start?.dateTime,
        end: item.end?.dateTime,
      }));

    return NextResponse.json({ busySlots });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Error interno en Outlook.' },
      { status: 500 }
    );
  }
}