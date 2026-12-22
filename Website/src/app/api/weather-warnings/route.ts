// GET /api/weather-warnings — WeatherWarnings for the saved state (lib/weatherWarnings.ts).
import { NextResponse } from 'next/server';
import { getWeatherWarnings } from '@/lib/weatherWarnings';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(await getWeatherWarnings());
}
