import { describe, expect, it } from 'vitest';
import { buildCsvDocument, formatCsvCell } from '@/lib/domain/csv';
import {
  canEditDetails,
  canRemoveRequest,
  canTransition,
  centsToDollars,
  createRequestSchema,
  dollarsToCents,
  DomainRuleError,
  getAllowedTransitions,
  parseCsvEnumParam,
  RETURN_REASONS,
  RETURN_STATUSES,
  updateRequestSchema,
  validateTransition,
} from '@/lib/domain/returns';

describe('ReturnDesk Business Rule 1: Fixed status flow', () => {
  it('allows only the defined legal transitions', () => {
    expect(getAllowedTransitions('Open')).toEqual(['In Review']);
    expect(getAllowedTransitions('In Review')).toEqual(['Approved', 'Rejected']);
    expect(getAllowedTransitions('Approved')).toEqual(['Completed']);
    expect(getAllowedTransitions('Rejected')).toEqual([]);
    expect(getAllowedTransitions('Completed')).toEqual([]);

    expect(canTransition('Open', 'In Review')).toBe(true);
    expect(canTransition('In Review', 'Approved')).toBe(true);
    expect(canTransition('In Review', 'Rejected')).toBe(true);
    expect(canTransition('Approved', 'Completed')).toBe(true);
  });

  it('refuses skipping states, moving backwards, or leaving final states', () => {
    const illegalPairs = [
      ['Open', 'Approved'],
      ['Open', 'Rejected'],
      ['Open', 'Completed'],
      ['Open', 'Open'],
      ['In Review', 'Open'],
      ['In Review', 'Completed'],
      ['Approved', 'In Review'],
      ['Approved', 'Rejected'],
      ['Rejected', 'Open'],
      ['Rejected', 'In Review'],
      ['Rejected', 'Approved'],
      ['Rejected', 'Completed'],
      ['Completed', 'Open'],
      ['Completed', 'Approved'],
      ['Completed', 'Rejected'],
    ] as const;

    for (const [from, to] of illegalPairs) {
      expect(canTransition(from, to)).toBe(false);
      expect(() =>
        validateTransition(from, {
          toStatus: to,
          resolution: to === 'Approved' ? 'Replacement' : undefined,
        })
      ).toThrowError(DomainRuleError);
    }
  });
});

describe('ReturnDesk Business Rule 2: Approval requires valid resolution & refund amount', () => {
  it('refuses Approval without a resolution', () => {
    expect(() =>
      validateTransition('In Review', { toStatus: 'Approved' })
    ).toThrowError(/resolution/i);
  });

  it('requires refundAmount > 0 when resolution is Refund', () => {
    expect(() =>
      validateTransition('In Review', {
        toStatus: 'Approved',
        resolution: 'Refund',
      })
    ).toThrowError(/greater than zero/i);

    expect(() =>
      validateTransition('In Review', {
        toStatus: 'Approved',
        resolution: 'Refund',
        refundAmount: 0,
      })
    ).toThrowError(/greater than 0/i);

    expect(() =>
      validateTransition('In Review', {
        toStatus: 'Approved',
        resolution: 'Refund',
        refundAmount: -15,
      })
    ).toThrowError(/greater than 0/i);

    const valid = validateTransition('In Review', {
      toStatus: 'Approved',
      resolution: 'Refund',
      refundAmount: 49.99,
    });
    expect(valid).toEqual({ resolution: 'Refund', refundAmountCents: 4999 });
  });

  it('forbids refundAmount when resolution is Replacement or Store Credit', () => {
    expect(() =>
      validateTransition('In Review', {
        toStatus: 'Approved',
        resolution: 'Replacement',
        refundAmount: 25,
      })
    ).toThrowError(/cannot be recorded/i);

    expect(() =>
      validateTransition('In Review', {
        toStatus: 'Approved',
        resolution: 'Store Credit',
        refundAmount: 0,
      })
    ).toThrowError(/cannot be recorded/i);

    expect(
      validateTransition('In Review', {
        toStatus: 'Approved',
        resolution: 'Replacement',
        refundAmount: null,
      })
    ).toEqual({ resolution: 'Replacement', refundAmountCents: null });

    expect(
      validateTransition('In Review', {
        toStatus: 'Approved',
        resolution: 'Store Credit',
      })
    ).toEqual({ resolution: 'Store Credit', refundAmountCents: null });
  });

  it('forbids setting resolution on non-approval transitions', () => {
    expect(() =>
      validateTransition('Open', {
        toStatus: 'In Review',
        resolution: 'Refund',
        refundAmount: 10,
      })
    ).toThrowError(/only be set when transitioning to 'Approved'/i);
  });
});

describe('ReturnDesk Business Rules 4 & 5: Edit locking and Removal eligibility', () => {
  it('allows editing only when Open or In Review', () => {
    expect(canEditDetails('Open')).toBe(true);
    expect(canEditDetails('In Review')).toBe(true);
    expect(canEditDetails('Approved')).toBe(false);
    expect(canEditDetails('Rejected')).toBe(false);
    expect(canEditDetails('Completed')).toBe(false);
  });

  it('allows removal only when Open or Rejected', () => {
    expect(canRemoveRequest('Open')).toBe(true);
    expect(canRemoveRequest('Rejected')).toBe(true);
    expect(canRemoveRequest('In Review')).toBe(false);
    expect(canRemoveRequest('Approved')).toBe(false);
    expect(canRemoveRequest('Completed')).toBe(false);
  });
});

describe('Validation, normalization, and currency precision', () => {
  it('normalizes whitespace and email casing on createRequestSchema', () => {
    const parsed = createRequestSchema.parse({
      customerName: '  Ananya   Sharma ',
      customerEmail: ' Ananya.Sharma@Example.COM ',
      customerPhone: '  ',
      orderNumber: '  ORD-1001 ',
      itemName: '  Lumbar   Cushion ',
      quantity: 2,
      reason: 'Damaged',
    });

    expect(parsed.customerName).toBe('Ananya Sharma');
    expect(parsed.customerEmail).toBe('ananya.sharma@example.com');
    expect(parsed.customerPhone).toBeNull();
    expect(parsed.orderNumber).toBe('ORD-1001');
    expect(parsed.itemName).toBe('Lumbar Cushion');
  });

  it('requires at least one field on updateRequestSchema', () => {
    expect(() => updateRequestSchema.parse({})).toThrow();
  });

  it('rejects >2 decimal places in refund amounts and handles integer cents cleanly', () => {
    expect(dollarsToCents(19.99)).toBe(1999);
    expect(dollarsToCents(19.999)).toBeNull();
    expect(centsToDollars(1999)).toBe(19.99);
    expect(centsToDollars(null)).toBeNull();
  });

  it('validates CSV filter params strictly', () => {
    expect(parseCsvEnumParam('Open,In Review', RETURN_STATUSES, 'status')).toEqual([
      'Open',
      'In Review',
    ]);
    expect(parseCsvEnumParam('Damaged', RETURN_REASONS, 'reason')).toEqual([
      'Damaged',
    ]);
    expect(() =>
      parseCsvEnumParam('Open,BogusStatus', RETURN_STATUSES, 'status')
    ).toThrowError(DomainRuleError);
  });

  it('escapes RFC-4180 CSV cells and neutralizes spreadsheet formula injection', () => {
    expect(formatCsvCell('Hello, "World"')).toBe('"Hello, ""World"""');
    expect(formatCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(formatCsvCell('+cmd|calc')).toBe("'+cmd|calc");
    expect(formatCsvCell(49.99, { isNumeric: true })).toBe('49.99');

    const doc = buildCsvDocument(
      ['Reference', 'Customer'],
      [[{ value: 'RET-1001' }, { value: 'Jane, Doe' }]]
    );
    expect(doc).toBe('Reference,Customer\r\nRET-1001,"Jane, Doe"\r\n');
  });
});
