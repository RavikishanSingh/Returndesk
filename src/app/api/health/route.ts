import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { getDb } from '@/db';

export async function GET() {
  try {
    const db = getDb();
    await db.execute(sql`SELECT 1`);
    return NextResponse.json(
      { ok: true, database: 'connected', timestamp: new Date().toISOString() },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('[HealthCheck Error]', error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'DATABASE_UNAVAILABLE',
          message: 'Unable to reach PostgreSQL database.',
        },
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
