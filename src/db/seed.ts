import 'dotenv/config';
import { sql } from 'drizzle-orm';
import { getDb, getPool } from './index';
import { returnEvents, returnNotes, returnRequests } from './schema';
import type {
  ReturnReason,
  ReturnResolution,
  ReturnStatus,
} from '@/lib/domain/returns';

interface SeedItem {
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  orderNumber: string;
  itemName: string;
  itemSku: string | null;
  quantity: number;
  reason: ReturnReason;
  issueDescription: string;
  status: ReturnStatus;
  resolution?: ReturnResolution;
  refundAmountCents?: number;
  daysAgo: number;
  removed?: boolean;
  notes?: Array<{ authorName: string; body: string; hoursAfterCreate: number }>;
}

const SEED_ITEMS: SeedItem[] = [
  // Open (7 active)
  {
    customerName: 'Aarav Mehta',
    customerEmail: 'aarav.mehta@example.com',
    customerPhone: '+1 (415) 555-0112',
    orderNumber: 'ORD-5011',
    itemName: 'Ergonomic Lumbar Cushion',
    itemSku: 'FR-LUM-01',
    quantity: 1,
    reason: 'Damaged',
    issueDescription: 'Outer parcel arrived crushed and foam core has a tear along the seam.',
    status: 'Open',
    daysAgo: 1,
    notes: [
      {
        authorName: 'Priya Nair',
        body: 'Customer emailed photos showing crushed carton and torn side seam.',
        hoursAfterCreate: 2,
      },
    ],
  },
  {
    customerName: 'Maya Lin',
    customerEmail: 'maya.lin@example.com',
    customerPhone: '+1 (206) 555-0194',
    orderNumber: 'ORD-5012',
    itemName: 'Memory Foam Seat Pad',
    itemSku: 'FR-SEAT-04',
    quantity: 2,
    reason: 'Wrong Item',
    issueDescription: 'Ordered charcoal gray seat pads (x2) but received navy travel pillows instead.',
    status: 'Open',
    daysAgo: 1,
  },
  {
    customerName: 'Lucas Fernandez',
    customerEmail: 'lucas.f@example.com',
    customerPhone: null,
    orderNumber: 'ORD-5013',
    itemName: 'Gel Arch Support Insoles',
    itemSku: 'FR-INS-M09',
    quantity: 1,
    reason: 'Size Issue',
    issueDescription: 'Ordered Men US 9–10, runs tight in running shoes; wants exchange for next size up.',
    status: 'Open',
    daysAgo: 2,
    notes: [
      {
        authorName: 'Jordan Lee',
        body: 'Verified US 10.5–12 variant is in stock if approved for replacement.',
        hoursAfterCreate: 4,
      },
    ],
  },
  {
    customerName: 'Chloe Bennett',
    customerEmail: 'chloe.bennett@example.com',
    customerPhone: '+1 (312) 555-0177',
    orderNumber: 'ORD-5014',
    itemName: 'Contoured Neck Travel Pillow',
    itemSku: 'FR-NECK-02',
    quantity: 1,
    reason: 'Not As Described',
    issueDescription: 'Listing showed snap-clasp closure, received elastic drawstring version.',
    status: 'Open',
    daysAgo: 2,
  },
  {
    customerName: 'Noah Patel',
    customerEmail: 'noah.patel@example.com',
    customerPhone: '+1 (646) 555-0148',
    orderNumber: 'ORD-5015',
    itemName: 'Adjustable Footrest Wedge',
    itemSku: 'FR-FOOT-01',
    quantity: 1,
    reason: 'Changed Mind',
    issueDescription: 'Purchased as gift, recipient already bought a standing desk mat.',
    status: 'Open',
    daysAgo: 3,
  },
  {
    customerName: 'Elena Rostova',
    customerEmail: 'elena.r@example.com',
    customerPhone: '+1 (512) 555-0130',
    orderNumber: 'ORD-5016',
    itemName: 'Orthopedic Heel Cups',
    itemSku: 'FR-HEEL-03',
    quantity: 3,
    reason: 'Damaged',
    issueDescription: 'Silicone edge split on one pair right out of sealed pouch.',
    status: 'Open',
    daysAgo: 3,
  },
  {
    customerName: 'Daniel Okafor',
    customerEmail: 'daniel.okafor@example.com',
    customerPhone: null,
    orderNumber: 'ORD-5017',
    itemName: 'Mesh Back Posture Brace',
    itemSku: 'FR-POST-L',
    quantity: 1,
    reason: 'Size Issue',
    issueDescription: 'Large strap feels loose around torso; requesting Medium replacement.',
    status: 'Open',
    daysAgo: 4,
  },

  // In Review (7 active)
  {
    customerName: 'Sophia Chen',
    customerEmail: 'sophia.chen@example.com',
    customerPhone: '+1 (408) 555-0162',
    orderNumber: 'ORD-5018',
    itemName: 'Cooling Gel Seat Cushion',
    itemSku: 'FR-GEL-07',
    quantity: 1,
    reason: 'Damaged',
    issueDescription: 'Gel pocket leaking slightly along the front edge.',
    status: 'In Review',
    daysAgo: 4,
    notes: [
      {
        authorName: 'Priya Nair',
        body: 'Moved to In Review; awaiting batch number photo from customer.',
        hoursAfterCreate: 3,
      },
      {
        authorName: 'Priya Nair',
        body: 'Batch #B26-091 confirmed; flagging QA team for potential lot issue.',
        hoursAfterCreate: 14,
      },
    ],
  },
  {
    customerName: 'Liam Gallagher',
    customerEmail: 'liam.g@example.com',
    customerPhone: '+1 (617) 555-0121',
    orderNumber: 'ORD-5019',
    itemName: 'Dual-Density Car Seat Pad',
    itemSku: 'FR-CAR-02',
    quantity: 1,
    reason: 'Not As Described',
    issueDescription: 'Expected non-slip silicone bottom; unit slides on leather seats.',
    status: 'In Review',
    daysAgo: 5,
    notes: [
      {
        authorName: 'Jordan Lee',
        body: 'Checking warehouse stock to see if older sku without grip base shipped by mistake.',
        hoursAfterCreate: 5,
      },
    ],
  },
  {
    customerName: 'Hannah Kim',
    customerEmail: 'hannah.kim@example.com',
    customerPhone: '+1 (213) 555-0183',
    orderNumber: 'ORD-5020',
    itemName: 'Knee Bolster Pillow',
    itemSku: 'FR-KNEE-01',
    quantity: 2,
    reason: 'Wrong Item',
    issueDescription: 'Ordered 2 knee bolsters, box contained 1 bolster and 1 wrist rest.',
    status: 'In Review',
    daysAgo: 5,
    notes: [
      {
        authorName: 'Marcus Vance',
        body: 'Fulfillment pack weight confirmed mismatch (1.1kg vs 1.6kg expected).',
        hoursAfterCreate: 8,
      },
    ],
  },
  {
    customerName: 'Ethan Brooks',
    customerEmail: 'ethan.brooks@example.com',
    customerPhone: null,
    orderNumber: 'ORD-5021',
    itemName: 'Compression Ankle Sleeve',
    itemSku: 'FR-ANK-M',
    quantity: 2,
    reason: 'Size Issue',
    issueDescription: 'Medium sleeves pinch around ankle bone after 15 minutes.',
    status: 'In Review',
    daysAgo: 6,
  },
  {
    customerName: 'Zoe Alvarez',
    customerEmail: 'zoe.alvarez@example.com',
    customerPhone: '+1 (305) 555-0155',
    orderNumber: 'ORD-5022',
    itemName: 'Bamboo Washable Cushion Cover',
    itemSku: 'FR-COV-05',
    quantity: 1,
    reason: 'Changed Mind',
    issueDescription: 'Color does not match office chair upholstery.',
    status: 'In Review',
    daysAgo: 6,
    notes: [
      {
        authorName: 'Jordan Lee',
        body: 'Confirmed item is unopened in original shrink wrap; eligible for store credit or refund.',
        hoursAfterCreate: 10,
      },
    ],
  },
  {
    customerName: 'Oliver Wright',
    customerEmail: 'oliver.wright@example.com',
    customerPhone: '+1 (720) 555-0109',
    orderNumber: 'ORD-5023',
    itemName: 'Standing Desk Anti-Fatigue Mat',
    itemSku: 'FR-MAT-01',
    quantity: 1,
    reason: 'Damaged',
    issueDescription: 'Corner curled permanently after delivery in bent box.',
    status: 'In Review',
    daysAgo: 7,
  },
  {
    customerName: 'Nadia Hassan',
    customerEmail: 'nadia.hassan@example.com',
    customerPhone: '+1 (713) 555-0190',
    orderNumber: 'ORD-5024',
    itemName: 'Ergonomic Mouse Wrist Rest',
    itemSku: 'FR-WRST-01',
    quantity: 1,
    reason: 'Not As Described',
    issueDescription: 'Memory foam feels significantly firmer than product video description.',
    status: 'In Review',
    daysAgo: 7,
  },

  // Approved (8 active across Refund, Replacement, Store Credit)
  {
    customerName: 'Isabella Rossi',
    customerEmail: 'isabella.rossi@example.com',
    customerPhone: '+1 (917) 555-0133',
    orderNumber: 'ORD-5025',
    itemName: 'Ergonomic Lumbar Cushion',
    itemSku: 'FR-LUM-01',
    quantity: 1,
    reason: 'Damaged',
    issueDescription: 'Zipper track misaligned and separated on first wash.',
    status: 'Approved',
    resolution: 'Refund',
    refundAmountCents: 4499,
    daysAgo: 8,
    notes: [
      {
        authorName: 'Priya Nair',
        body: 'Photo verified zipper defect. Approved full refund ($44.99); no return pickup needed.',
        hoursAfterCreate: 6,
      },
    ],
  },
  {
    customerName: 'Benjamin Clark',
    customerEmail: 'ben.clark@example.com',
    customerPhone: '+1 (503) 555-0141',
    orderNumber: 'ORD-5026',
    itemName: 'Gel Arch Support Insoles',
    itemSku: 'FR-INS-L11',
    quantity: 1,
    reason: 'Size Issue',
    issueDescription: 'Size Large too big for EU 42 sneakers; exchanging for Medium.',
    status: 'Approved',
    resolution: 'Replacement',
    daysAgo: 8,
    notes: [
      {
        authorName: 'Marcus Vance',
        body: 'Replacement Medium pair queued at warehouse.',
        hoursAfterCreate: 9,
      },
    ],
  },
  {
    customerName: 'Tara Singh',
    customerEmail: 'tara.singh@example.com',
    customerPhone: '+1 (404) 555-0167',
    orderNumber: 'ORD-5027',
    itemName: 'Contoured Neck Travel Pillow',
    itemSku: 'FR-NECK-02',
    quantity: 1,
    reason: 'Changed Mind',
    issueDescription: 'Trip postponed, customer requested store credit for future order.',
    status: 'Approved',
    resolution: 'Store Credit',
    daysAgo: 9,
    notes: [
      {
        authorName: 'Jordan Lee',
        body: 'Customer opted for Store Credit (+10% loyalty bonus code attached).',
        hoursAfterCreate: 7,
      },
    ],
  },
  {
    customerName: 'Samuel Adeyemi',
    customerEmail: 'sam.adeyemi@example.com',
    customerPhone: null,
    orderNumber: 'ORD-5028',
    itemName: 'Memory Foam Seat Pad',
    itemSku: 'FR-SEAT-04',
    quantity: 2,
    reason: 'Wrong Item',
    issueDescription: 'Shipped wrong color variant for two-pack bundle.',
    status: 'Approved',
    resolution: 'Replacement',
    daysAgo: 10,
  },
  {
    customerName: 'Grace Taylor',
    customerEmail: 'grace.taylor@example.com',
    customerPhone: '+1 (602) 555-0118',
    orderNumber: 'ORD-5029',
    itemName: 'Adjustable Footrest Wedge',
    itemSku: 'FR-FOOT-01',
    quantity: 1,
    reason: 'Not As Described',
    issueDescription: 'Height adjustment strap missing hook-and-loop anchor.',
    status: 'Approved',
    resolution: 'Refund',
    refundAmountCents: 3850,
    daysAgo: 10,
    notes: [
      {
        authorName: 'Marcus Vance',
        body: 'Approved $38.50 refund upon carrier drop-off scan.',
        hoursAfterCreate: 12,
      },
    ],
  },
  {
    customerName: 'Victor Zhou',
    customerEmail: 'victor.zhou@example.com',
    customerPhone: '+1 (415) 555-0188',
    orderNumber: 'ORD-5030',
    itemName: 'Cooling Gel Seat Cushion',
    itemSku: 'FR-GEL-07',
    quantity: 1,
    reason: 'Changed Mind',
    issueDescription: 'Prefers firmer seat cushion model.',
    status: 'Approved',
    resolution: 'Store Credit',
    daysAgo: 11,
  },
  {
    customerName: 'Amara Nwosu',
    customerEmail: 'amara.nwosu@example.com',
    customerPhone: '+1 (214) 555-0174',
    orderNumber: 'ORD-5031',
    itemName: 'Standing Desk Anti-Fatigue Mat',
    itemSku: 'FR-MAT-01',
    quantity: 1,
    reason: 'Damaged',
    issueDescription: 'Surface puncture visible upon unboxing.',
    status: 'Approved',
    resolution: 'Refund',
    refundAmountCents: 6400,
    daysAgo: 11,
  },
  {
    customerName: 'Julian Weber',
    customerEmail: 'julian.weber@example.com',
    customerPhone: null,
    orderNumber: 'ORD-5032',
    itemName: 'Mesh Back Posture Brace',
    itemSku: 'FR-POST-S',
    quantity: 1,
    reason: 'Size Issue',
    issueDescription: 'Small size tight across shoulders; switching to Medium.',
    status: 'Approved',
    resolution: 'Replacement',
    daysAgo: 12,
  },

  // Rejected (6 active)
  {
    customerName: 'kevin.miller',
    customerEmail: 'kevin.miller@example.com',
    customerPhone: '+1 (303) 555-0151',
    orderNumber: 'ORD-5033',
    itemName: 'Memory Foam Seat Pad',
    itemSku: 'FR-SEAT-04',
    quantity: 1,
    reason: 'Changed Mind',
    issueDescription: 'Request submitted 94 days after delivery outside 30-day return window.',
    status: 'Rejected',
    daysAgo: 12,
    notes: [
      {
        authorName: 'Priya Nair',
        body: 'Delivered 94 days ago; past 30-day return policy window.',
        hoursAfterCreate: 4,
      },
      {
        authorName: 'Priya Nair',
        body: 'Sent polite denial email with 15% discount code for next purchase.',
        hoursAfterCreate: 5,
      },
    ],
  },
  {
    customerName: 'Rachel Green',
    customerEmail: 'rachel.g@example.com',
    customerPhone: '+1 (212) 555-0144',
    orderNumber: 'ORD-5034',
    itemName: 'Compression Ankle Sleeve',
    itemSku: 'FR-ANK-L',
    quantity: 1,
    reason: 'Damaged',
    issueDescription: 'Claimed torn fabric, but photos showed intentional scissor cut.',
    status: 'Rejected',
    daysAgo: 13,
    notes: [
      {
        authorName: 'Marcus Vance',
        body: 'Damage appears post-use modification rather than manufacturing fault.',
        hoursAfterCreate: 11,
      },
    ],
  },
  {
    customerName: 'Owen Murphy',
    customerEmail: 'owen.murphy@example.com',
    customerPhone: null,
    orderNumber: 'ORD-5035',
    itemName: 'Orthopedic Heel Cups',
    itemSku: 'FR-HEEL-03',
    quantity: 2,
    reason: 'Size Issue',
    issueDescription: 'Final-sale clearance pack marked non-returnable at checkout.',
    status: 'Rejected',
    daysAgo: 14,
  },
  {
    customerName: 'Sienna Hayes',
    customerEmail: 'sienna.hayes@example.com',
    customerPhone: '+1 (619) 555-0169',
    orderNumber: 'ORD-5036',
    itemName: 'Ergonomic Mouse Wrist Rest',
    itemSku: 'FR-WRST-01',
    quantity: 1,
    reason: 'Not As Described',
    issueDescription: 'Order number belongs to unverified third-party reseller.',
    status: 'Rejected',
    daysAgo: 14,
    notes: [
      {
        authorName: 'Jordan Lee',
        body: 'Serial belongs to marketplace liquidation batch, not direct store purchase.',
        hoursAfterCreate: 6,
      },
    ],
  },
  {
    customerName: 'Caleb Foster',
    customerEmail: 'caleb.foster@example.com',
    customerPhone: '+1 (801) 555-0126',
    orderNumber: 'ORD-5037',
    itemName: 'Bamboo Washable Cushion Cover',
    itemSku: 'FR-COV-05',
    quantity: 1,
    reason: 'Wrong Item',
    issueDescription: 'Package actually matched SKU ordered on invoice.',
    status: 'Rejected',
    daysAgo: 15,
  },
  {
    customerName: 'Freya Lindqvist',
    customerEmail: 'freya.l@example.com',
    customerPhone: '+1 (206) 555-0137',
    orderNumber: 'ORD-5038',
    itemName: 'Knee Bolster Pillow',
    itemSku: 'FR-KNEE-01',
    quantity: 1,
    reason: 'Changed Mind',
    issueDescription: 'Duplicate claim after prior warranty replacement already fulfilled.',
    status: 'Rejected',
    daysAgo: 16,
  },

  // Completed (7 active across Refund, Replacement, Store Credit)
  {
    customerName: 'Mateo Silva',
    customerEmail: 'mateo.silva@example.com',
    customerPhone: '+1 (305) 555-0181',
    orderNumber: 'ORD-5039',
    itemName: 'Dual-Density Car Seat Pad',
    itemSku: 'FR-CAR-02',
    quantity: 1,
    reason: 'Damaged',
    issueDescription: 'Buckle clip snapped during transit.',
    status: 'Completed',
    resolution: 'Refund',
    refundAmountCents: 5200,
    daysAgo: 17,
    notes: [
      {
        authorName: 'Priya Nair',
        body: 'Photos confirmed snapped clasp. Approved $52.00 refund.',
        hoursAfterCreate: 4,
      },
      {
        authorName: 'Priya Nair',
        body: 'Stripe refund #re_98412 settled to customer card.',
        hoursAfterCreate: 28,
      },
    ],
  },
  {
    customerName: 'Aria Montgomery',
    customerEmail: 'aria.m@example.com',
    customerPhone: '+1 (415) 555-0199',
    orderNumber: 'ORD-5040',
    itemName: 'Ergonomic Lumbar Cushion',
    itemSku: 'FR-LUM-01',
    quantity: 1,
    reason: 'Wrong Item',
    issueDescription: 'Received standard cushion instead of XL lumbar model.',
    status: 'Completed',
    resolution: 'Replacement',
    daysAgo: 18,
    notes: [
      {
        authorName: 'Jordan Lee',
        body: 'Replacement XL cushion delivered via tracking #1Z999AA101.',
        hoursAfterCreate: 36,
      },
    ],
  },
  {
    customerName: 'Henry Turner',
    customerEmail: 'henry.turner@example.com',
    customerPhone: null,
    orderNumber: 'ORD-5041',
    itemName: 'Gel Arch Support Insoles',
    itemSku: 'FR-INS-M09',
    quantity: 2,
    reason: 'Size Issue',
    issueDescription: 'Two pairs did not fit wide work boots.',
    status: 'Completed',
    resolution: 'Store Credit',
    daysAgo: 18,
    notes: [
      {
        authorName: 'Marcus Vance',
        body: 'Issued $59.98 store credit voucher to account.',
        hoursAfterCreate: 20,
      },
    ],
  },
  {
    customerName: 'Layla Al-Mansoor',
    customerEmail: 'layla.am@example.com',
    customerPhone: '+1 (650) 555-0140',
    orderNumber: 'ORD-5042',
    itemName: 'Contoured Neck Travel Pillow',
    itemSku: 'FR-NECK-02',
    quantity: 1,
    reason: 'Not As Described',
    issueDescription: 'Carry pouch missing inside packaging.',
    status: 'Completed',
    resolution: 'Refund',
    refundAmountCents: 2995,
    daysAgo: 19,
  },
  {
    customerName: 'Isaac Goldberg',
    customerEmail: 'isaac.g@example.com',
    customerPhone: '+1 (917) 555-0120',
    orderNumber: 'ORD-5043',
    itemName: 'Adjustable Footrest Wedge',
    itemSku: 'FR-FOOT-01',
    quantity: 1,
    reason: 'Changed Mind',
    issueDescription: 'Returned unused within 10 days.',
    status: 'Completed',
    resolution: 'Refund',
    refundAmountCents: 3850,
    daysAgo: 20,
    notes: [
      {
        authorName: 'Priya Nair',
        body: 'Warehouse inspected unopened box; refund processed.',
        hoursAfterCreate: 48,
      },
    ],
  },
  {
    customerName: 'Ruby Campbell',
    customerEmail: 'ruby.campbell@example.com',
    customerPhone: '+1 (512) 555-0172',
    orderNumber: 'ORD-5044',
    itemName: 'Standing Desk Anti-Fatigue Mat',
    itemSku: 'FR-MAT-01',
    quantity: 1,
    reason: 'Damaged',
    issueDescription: 'Beveled edge peeling on arrival.',
    status: 'Completed',
    resolution: 'Replacement',
    daysAgo: 21,
  },
  {
    customerName: 'Leo Novak',
    customerEmail: 'leo.novak@example.com',
    customerPhone: '+1 (312) 555-0165',
    orderNumber: 'ORD-5045',
    itemName: 'Cooling Gel Seat Cushion',
    itemSku: 'FR-GEL-07',
    quantity: 1,
    reason: 'Not As Described',
    issueDescription: 'Cover color darker than studio photos.',
    status: 'Completed',
    resolution: 'Store Credit',
    daysAgo: 21,
  },

  // Example of Rule 3 lifecycle: an earlier Completed request + a newer Open request for a DIFFERENT order,
  // PLUS a historical soft-removed request preserved in DB (not visible in desk list)
  {
    customerName: 'Aarav Mehta',
    customerEmail: 'aarav.mehta@example.com',
    customerPhone: '+1 (415) 555-0112',
    orderNumber: 'ORD-4990',
    itemName: 'Ergonomic Lumbar Cushion',
    itemSku: 'FR-LUM-01',
    quantity: 1,
    reason: 'Changed Mind',
    issueDescription: 'Test duplicate entry raised by mistake and taken off the desk.',
    status: 'Open',
    daysAgo: 15,
    removed: true,
    notes: [
      {
        authorName: 'Priya Nair',
        body: 'Raised against wrong order by mistake; removed from active desk.',
        hoursAfterCreate: 1,
      },
    ],
  },
];

async function main() {
  const db = getDb();
  const shouldReset = process.argv.includes('--reset');

  if (shouldReset) {
    console.log('Resetting existing ReturnDesk tables (--reset)...');
    await db.execute(
      sql`TRUNCATE TABLE return_events, return_notes, return_requests RESTART IDENTITY CASCADE`
    );
    await db.execute(sql`ALTER SEQUENCE return_request_ref_seq RESTART WITH 1001`);
  } else {
    const [{ count }] = await db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(returnRequests);

    if (count > 0) {
      console.log(
        `Database already contains ${count} return request(s). Skipping seed. Pass --reset to wipe and reseed.`
      );
      return;
    }
  }

  console.log(`Seeding ${SEED_ITEMS.length} return requests...`);
  const now = Date.now();

  await db.transaction(async (tx) => {
    for (const item of SEED_ITEMS) {
      const createdAt = new Date(now - item.daysAgo * 24 * 60 * 60 * 1000);
      const decidedAt =
        item.status === 'Approved' ||
        item.status === 'Rejected' ||
        item.status === 'Completed'
          ? new Date(createdAt.getTime() + 8 * 60 * 60 * 1000)
          : null;
      const completedAt =
        item.status === 'Completed'
          ? new Date(createdAt.getTime() + 36 * 60 * 60 * 1000)
          : null;
      const removedAt = item.removed
        ? new Date(createdAt.getTime() + 2 * 60 * 60 * 1000)
        : null;
      const updatedAt = removedAt ?? completedAt ?? decidedAt ?? createdAt;

      const [inserted] = await tx
        .insert(returnRequests)
        .values({
          customerName:
            item.customerName === 'kevin.miller'
              ? 'Kevin Miller'
              : item.customerName,
          customerEmail: item.customerEmail,
          customerPhone: item.customerPhone,
          orderNumber: item.orderNumber,
          itemName: item.itemName,
          itemSku: item.itemSku,
          quantity: item.quantity,
          reason: item.reason,
          issueDescription: item.issueDescription,
          status: item.status,
          resolution: item.resolution ?? null,
          refundAmountCents: item.refundAmountCents ?? null,
          decidedAt,
          completedAt,
          removedAt,
          createdAt,
          updatedAt,
        })
        .returning();

      // Build realistic status lifecycle events
      await tx.insert(returnEvents).values({
        requestId: inserted.id,
        eventType: 'created',
        fromStatus: null,
        toStatus: 'Open',
        actorName: 'Support Agent',
        summary: `Return request ${inserted.reference} opened for ${inserted.itemName} (×${inserted.quantity}) on ${inserted.orderNumber}.`,
        metadata: {
          reason: inserted.reason,
          orderNumber: inserted.orderNumber,
        },
        createdAt,
      });

      if (item.status !== 'Open') {
        await tx.insert(returnEvents).values({
          requestId: inserted.id,
          eventType: 'status_changed',
          fromStatus: 'Open',
          toStatus: 'In Review',
          actorName: 'Priya Nair',
          summary: 'Moved status from Open to In Review.',
          createdAt: new Date(createdAt.getTime() + 3 * 60 * 60 * 1000),
        });
      }

      if (item.status === 'Approved' || item.status === 'Completed') {
        const resText =
          item.resolution === 'Refund' && item.refundAmountCents
            ? `Approved with Refund of $${(item.refundAmountCents / 100).toFixed(2)}.`
            : `Approved with ${item.resolution}.`;

        await tx.insert(returnEvents).values({
          requestId: inserted.id,
          eventType: 'status_changed',
          fromStatus: 'In Review',
          toStatus: 'Approved',
          actorName: 'Marcus Vance',
          summary: resText,
          metadata: {
            resolution: item.resolution,
            refundAmountCents: item.refundAmountCents ?? null,
          },
          createdAt: decidedAt ?? updatedAt,
        });
      } else if (item.status === 'Rejected') {
        await tx.insert(returnEvents).values({
          requestId: inserted.id,
          eventType: 'status_changed',
          fromStatus: 'In Review',
          toStatus: 'Rejected',
          actorName: 'Jordan Lee',
          summary: 'Moved status from In Review to Rejected.',
          createdAt: decidedAt ?? updatedAt,
        });
      }

      if (item.status === 'Completed') {
        await tx.insert(returnEvents).values({
          requestId: inserted.id,
          eventType: 'status_changed',
          fromStatus: 'Approved',
          toStatus: 'Completed',
          actorName: 'Priya Nair',
          summary: 'Moved status from Approved to Completed.',
          createdAt: completedAt ?? updatedAt,
        });
      }

      if (item.notes && item.notes.length > 0) {
        for (const note of item.notes) {
          const noteTime = new Date(
            createdAt.getTime() + note.hoursAfterCreate * 60 * 60 * 1000
          );
          await tx.insert(returnNotes).values({
            requestId: inserted.id,
            authorName: note.authorName,
            body: note.body,
            createdAt: noteTime,
          });
          await tx.insert(returnEvents).values({
            requestId: inserted.id,
            eventType: 'note_added',
            fromStatus: item.status,
            toStatus: item.status,
            actorName: note.authorName,
            summary: `Note added by ${note.authorName}.`,
            createdAt: noteTime,
          });
        }
      }

      if (removedAt) {
        await tx.insert(returnEvents).values({
          requestId: inserted.id,
          eventType: 'removed',
          fromStatus: item.status,
          toStatus: item.status,
          actorName: 'Priya Nair',
          summary: `Request ${inserted.reference} taken off the desk.`,
          createdAt: removedAt,
        });
      }
    }
  });

  const activeCount = SEED_ITEMS.filter((i) => !i.removed).length;
  console.log(
    `Seed complete: inserted ${SEED_ITEMS.length} total rows (${activeCount} active across all statuses & reasons, 1 historical soft-removed).`
  );
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await getPool().end();
  });
