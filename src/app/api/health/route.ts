import { NextResponse } from 'next/server';
import { isNull, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { returnRequests } from '@/db/schema';

/**
 * Lightweight database readiness probe reporting active queue size or 503 if unreachable.
 */
export async function GET() {
  try {
    const db = getDb();
    const [row] = await db
      .select({ activeRequests: sql<number>`COUNT(*)::int` })
      .from(returnRequests)
      .where(isNull(returnRequests.removedAt));

    return NextResponse.json(
      {
        ok: true,
        database: 'connected',
        activeRequests: row?.activeRequests ?? 0,
        timestamp: new Date().toISOString(),
      },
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
