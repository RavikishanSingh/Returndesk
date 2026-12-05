import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb, getPool } from '@/db';
import { returnRequests } from '@/db/schema';
import {
  DELETE as deleteRequestRoute,
  GET as getRequestRoute,
  PATCH as patchRequestRoute,
} from '@/app/api/requests/[id]/route';
import { POST as postTransitionRoute } from '@/app/api/requests/[id]/transition/route';
import {
  DELETE as deleteNoteRoute,
  PATCH as patchNoteRoute,
  POST as postNoteRoute,
} from '@/app/api/requests/[id]/notes/route';
import {
  GET as listRequestsRoute,
  POST as createRequestRoute,
} from '@/app/api/requests/route';
import { GET as exportRequestsRoute } from '@/app/api/requests/export/route';

const hasLiveDatabase = Boolean(process.env.DATABASE_URL);

function makeJsonRequest(url: string, method: string, body?: unknown): Request {
  return new Request(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe.skipIf(!hasLiveDatabase)(
  'ReturnDesk PostgreSQL + API Route Integration (All 5 Business Rules)',
  () => {
    const createdIds: string[] = [];
    const testOrderPrefix = `ITEST-${Date.now()}`;

    beforeAll(async () => {
      // Verify PostgreSQL connectivity
      const db = getDb();
      await db.select({ id: returnRequests.id }).from(returnRequests).limit(1);
    });

    afterAll(async () => {
      // Clean up rows created during this test run (respecting restrict FK order)
      if (createdIds.length > 0) {
        const pool = getPool();
        await pool.query(
          `DELETE FROM return_events WHERE request_id = ANY($1::uuid[])`,
          [createdIds]
        );
        await pool.query(
          `DELETE FROM return_notes WHERE request_id = ANY($1::uuid[])`,
          [createdIds]
        );
        await pool.query(
          `DELETE FROM return_requests WHERE id = ANY($1::uuid[])`,
          [createdIds]
        );
      }
      await getPool().end();
    });

    it('creates a request with a server-generated RET-XXXX reference and enforces Rule 3 (one live request per item)', async () => {
      const orderNumber = `${testOrderPrefix}-R3`;
      const itemName = 'Lumbar Test Cushion';

      const res1 = await createRequestRoute(
        makeJsonRequest('http://localhost/api/requests', 'POST', {
          customerName: 'Integration Customer',
          customerEmail: 'itest@example.com',
          orderNumber,
          itemName,
          quantity: 1,
          reason: 'Damaged',
        })
      );
      expect(res1.status).toBe(201);
      const body1 = await res1.json();
      expect(body1.request.reference).toMatch(/^RET-\d+$/);
      expect(body1.request.status).toBe('Open');
      createdIds.push(body1.request.id);

      // Duplicate live request with different casing & spaces must be refused (409)
      const resDup = await createRequestRoute(
        makeJsonRequest('http://localhost/api/requests', 'POST', {
          customerName: 'Integration Customer',
          customerEmail: 'itest@example.com',
          orderNumber: ` ${orderNumber.toLowerCase()} `,
          itemName: `  ${itemName.toUpperCase()} `,
          quantity: 1,
          reason: 'Wrong Item',
        })
      );
      expect(resDup.status).toBe(409);
      const errDup = await resDup.json();
      expect(errDup.error.code).toBe('DUPLICATE_LIVE_REQUEST');

      // Move to In Review -> Rejected (closed out)
      const resReview = await postTransitionRoute(
        makeJsonRequest(
          `http://localhost/api/requests/${body1.request.id}/transition`,
          'POST',
          { toStatus: 'In Review' }
        ),
        { params: Promise.resolve({ id: body1.request.id }) }
      );
      expect(resReview.status).toBe(200);

      const resReject = await postTransitionRoute(
        makeJsonRequest(
          `http://localhost/api/requests/${body1.request.id}/transition`,
          'POST',
          { toStatus: 'Rejected' }
        ),
        { params: Promise.resolve({ id: body1.request.id }) }
      );
      expect(resReject.status).toBe(200);

      // Now creating a new request for the same order & item must succeed
      const res2 = await createRequestRoute(
        makeJsonRequest('http://localhost/api/requests', 'POST', {
          customerName: 'Integration Customer',
          customerEmail: 'itest@example.com',
          orderNumber,
          itemName,
          quantity: 1,
          reason: 'Damaged',
        })
      );
      expect(res2.status).toBe(201);
      const body2 = await res2.json();
      createdIds.push(body2.request.id);
    });

    it('enforces Rule 1 (status flow), Rule 2 (approval resolution & refundAmount), and Rule 4 (locked once decided + append-only notes)', async () => {
      const resCreate = await createRequestRoute(
        makeJsonRequest('http://localhost/api/requests', 'POST', {
          customerName: 'Lifecycle Tester',
          customerEmail: 'lifecycle@example.com',
          orderNumber: `${testOrderPrefix}-R124`,
          itemName: 'Seat Cushion Pro',
          quantity: 2,
          reason: 'Not As Described',
        })
      );
      expect(resCreate.status).toBe(201);
      const { request: created } = await resCreate.json();
      const id = created.id as string;
      createdIds.push(id);

      // Illegal jump Open -> Completed must return 409
      const badJump = await postTransitionRoute(
        makeJsonRequest(`http://localhost/api/requests/${id}/transition`, 'POST', {
          toStatus: 'Completed',
        }),
        { params: Promise.resolve({ id }) }
      );
      expect(badJump.status).toBe(409);

      // Editable while Open
      const editOpen = await patchRequestRoute(
        makeJsonRequest(`http://localhost/api/requests/${id}`, 'PATCH', {
          quantity: 3,
        }),
        { params: Promise.resolve({ id }) }
      );
      expect(editOpen.status).toBe(200);
      expect((await editOpen.json()).request.quantity).toBe(3);

      // Move Open -> In Review
      const toReview = await postTransitionRoute(
        makeJsonRequest(`http://localhost/api/requests/${id}/transition`, 'POST', {
          toStatus: 'In Review',
        }),
        { params: Promise.resolve({ id }) }
      );
      expect(toReview.status).toBe(200);

      // Rule 2: Approval without resolution -> 422
      const noRes = await postTransitionRoute(
        makeJsonRequest(`http://localhost/api/requests/${id}/transition`, 'POST', {
          toStatus: 'Approved',
        }),
        { params: Promise.resolve({ id }) }
      );
      expect(noRes.status).toBe(422);

      // Rule 2: Refund with 0 amount -> 422
      const zeroRefund = await postTransitionRoute(
        makeJsonRequest(`http://localhost/api/requests/${id}/transition`, 'POST', {
          toStatus: 'Approved',
          resolution: 'Refund',
          refundAmount: 0,
        }),
        { params: Promise.resolve({ id }) }
      );
      expect(zeroRefund.status).toBe(422);

      // Rule 2: Replacement with refundAmount -> 422
      const badReplacement = await postTransitionRoute(
        makeJsonRequest(`http://localhost/api/requests/${id}/transition`, 'POST', {
          toStatus: 'Approved',
          resolution: 'Replacement',
          refundAmount: 15,
        }),
        { params: Promise.resolve({ id }) }
      );
      expect(badReplacement.status).toBe(422);

      // Valid Approval with Refund > 0
      const approved = await postTransitionRoute(
        makeJsonRequest(`http://localhost/api/requests/${id}/transition`, 'POST', {
          toStatus: 'Approved',
          resolution: 'Refund',
          refundAmount: 55.25,
        }),
        { params: Promise.resolve({ id }) }
      );
      expect(approved.status).toBe(200);
      const approvedBody = await approved.json();
      expect(approvedBody.request.refundAmount).toBe(55.25);

      // Rule 4: Editing details once Approved must be refused (409)
      const editLocked = await patchRequestRoute(
        makeJsonRequest(`http://localhost/api/requests/${id}`, 'PATCH', {
          customerName: 'Should Fail',
        }),
        { params: Promise.resolve({ id }) }
      );
      expect(editLocked.status).toBe(409);
      expect((await editLocked.json()).error.code).toBe('REQUEST_LOCKED');

      // Rule 4: Adding notes still succeeds even after Approved/Completed
      const noteRes = await postNoteRoute(
        makeJsonRequest(`http://localhost/api/requests/${id}/notes`, 'POST', {
          authorName: 'QA Reviewer',
          body: 'Refund approved and queued.',
        }),
        { params: Promise.resolve({ id }) }
      );
      expect(noteRes.status).toBe(201);

      // List and CSV export endpoints must report accurate non-zero notesCount
      const listWithNote = await listRequestsRoute(
        new Request(
          `http://localhost/api/requests?search=${encodeURIComponent(`${testOrderPrefix}-R124`)}`
        )
      );
      expect(listWithNote.status).toBe(200);
      const listWithNoteBody = await listWithNote.json();
      expect(listWithNoteBody.items[0]?.notesCount).toBe(1);

      const exportWithNote = await exportRequestsRoute(
        new Request(
          `http://localhost/api/requests/export?search=${encodeURIComponent(`${testOrderPrefix}-R124`)}`
        )
      );
      expect(exportWithNote.status).toBe(200);
      expect(await exportWithNote.text()).toContain(',1,');

      // Notes cannot be edited or deleted (405)
      expect(patchNoteRoute().status).toBe(405);
      expect(deleteNoteRoute().status).toBe(405);

      // Rule 5: Cannot remove Approved request (409)
      const removeApproved = await deleteRequestRoute(
        makeJsonRequest(`http://localhost/api/requests/${id}`, 'DELETE'),
        { params: Promise.resolve({ id }) }
      );
      expect(removeApproved.status).toBe(409);

      // Approved -> Completed
      const completed = await postTransitionRoute(
        makeJsonRequest(`http://localhost/api/requests/${id}/transition`, 'POST', {
          toStatus: 'Completed',
        }),
        { params: Promise.resolve({ id }) }
      );
      expect(completed.status).toBe(200);

      // Completed is final: cannot transition out
      const afterComplete = await postTransitionRoute(
        makeJsonRequest(`http://localhost/api/requests/${id}/transition`, 'POST', {
          toStatus: 'Rejected',
        }),
        { params: Promise.resolve({ id }) }
      );
      expect(afterComplete.status).toBe(409);
    });

    it('enforces Rule 5 (soft removal hides from list/get while preserving Postgres row) and SQL search/filter/sort/paging', async () => {
      const orderNumber = `${testOrderPrefix}-R5`;
      const resCreate = await createRequestRoute(
        makeJsonRequest('http://localhost/api/requests', 'POST', {
          customerName: 'Soft Remove User',
          customerEmail: 'softremove@example.com',
          orderNumber,
          itemName: 'Footrest Mat',
          quantity: 1,
          reason: 'Changed Mind',
        })
      );
      expect(resCreate.status).toBe(201);
      const { request: created } = await resCreate.json();
      const id = created.id as string;
      createdIds.push(id);

      // Search & filter finds it in SQL
      const searchRes = await listRequestsRoute(
        new Request(
          `http://localhost/api/requests?search=${encodeURIComponent(orderNumber)}&status=Open&reason=Changed%20Mind&page=1&pageSize=10`
        )
      );
      expect(searchRes.status).toBe(200);
      const searchBody = await searchRes.json();
      expect(searchBody.items.some((r: { id: string }) => r.id === id)).toBe(true);

      // Soft remove Open request
      const delRes = await deleteRequestRoute(
        makeJsonRequest(`http://localhost/api/requests/${id}`, 'DELETE'),
        { params: Promise.resolve({ id }) }
      );
      expect(delRes.status).toBe(200);

      // Fetching it via GET must now return 404
      const getAfter = await getRequestRoute(
        makeJsonRequest(`http://localhost/api/requests/${id}`, 'GET'),
        { params: Promise.resolve({ id }) }
      );
      expect(getAfter.status).toBe(404);

      // Searching for it via list must return 0 matching rows
      const listAfter = await listRequestsRoute(
        new Request(
          `http://localhost/api/requests?search=${encodeURIComponent(orderNumber)}`
        )
      );
      expect(listAfter.status).toBe(200);
      expect((await listAfter.json()).items).toHaveLength(0);

      // Verify row STILL exists in PostgreSQL with removed_at set
      const db = getDb();
      const [dbRow] = await db
        .select()
        .from(returnRequests)
        .where(eq(returnRequests.id, id));
      expect(dbRow).toBeDefined();
      expect(dbRow.removedAt).not.toBeNull();
    });

    it('exports filtered PostgreSQL results as RFC-4180 CSV and rejects invalid filters', async () => {
      const exportRes = await exportRequestsRoute(
        new Request(
          'http://localhost/api/requests/export?status=Approved&reason=Damaged'
        )
      );
      expect(exportRes.status).toBe(200);
      expect(exportRes.headers.get('content-type')).toContain('text/csv');
      expect(exportRes.headers.get('content-disposition')).toContain(
        'returndesk-returns-'
      );

      const csvText = await exportRes.text();
      expect(csvText).toContain('Reference,Status,Reason,Resolution');
      expect(csvText).toContain('Approved,Damaged');

      const badExport = await exportRequestsRoute(
        new Request('http://localhost/api/requests/export?status=NotAStatus')
      );
      expect(badExport.status).toBe(400);
      expect((await badExport.json()).error.code).toBe('INVALID_QUERY_PARAM');
    });
  }
);
