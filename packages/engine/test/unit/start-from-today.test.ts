// D840, the owner's answer to PLAN.md question 69 (Way B): setup plans pay a
// working day early when payday is on a weekend or bank holiday. When that
// early day has already gone, the plan starts with the next payday instead,
// keeping every payday after it exactly as it was. Set up on every day of
// the week, for every way setup asks how often pay comes, around weekends
// and the bank holidays at Christmas, New Year and Easter.

import { describe, expect, it } from 'vitest';
import {
  addDays,
  editPlan,
  formatDate,
  type HolidayRule,
  parseDate,
  type Schedule,
  type Series,
  startFromToday,
  workOutPayday,
  workOutPayments,
  workOutPlan,
} from '../../src/index.ts';
import {
  addAccount,
  addPayment,
  build,
  chooseMainPay,
  emptyPlan,
  inputFor,
} from '../fixtures/from-empty.ts';
import { englandAndWales, noBankHolidays } from '../fixtures/holidays.ts';
import { account, balanceUpdate, pounds } from '../fixtures/plan.ts';
import { series } from '../fixtures/series.ts';

/** Pay as setup saves it (step 5b-2): money in, an estimate, a working day early. */
function pay(start: string, schedule: Schedule, fields: Partial<Series> = {}): Series {
  return series({
    id: 'pay',
    name: 'Pay',
    direction: 'in',
    amount: pounds('1900.00'),
    type: 'pay',
    isEstimate: true,
    holidayRule: 'working-day-before',
    start,
    schedule,
    ...fields,
  });
}

const monthlyOn = (day: number): Schedule => ({
  kind: 'monthly',
  every: 1,
  on: { kind: 'day', day },
});
const weekly = (every: number): Schedule => ({ kind: 'weekly', every });

/** The days the engine gives, as "gone" and "first" with their dates from the schedule. */
function daysText(request: Parameters<typeof startFromToday>[0]) {
  const { gone, first, series: planned } = startFromToday(request);
  return {
    gone: gone === null ? null : `${gone.originalDate} paid ${gone.date}`,
    first: first === null ? null : `${first.originalDate} paid ${first.date}`,
    start: planned.start,
  };
}

describe("Sam's example: about £1,900 on the 25th, set up on Sat 24 Oct 2026 (question 69)", () => {
  const typed = pay('2026-10-25', monthlyOn(25));

  it('Sun 25 Oct is paid early on Fri 23 Oct, which has gone, so the plan starts on Wed 25 Nov', () => {
    expect(daysText({ series: typed, today: '2026-10-24', holidays: englandAndWales })).toEqual({
      gone: '2026-10-25 paid 2026-10-23',
      first: '2026-11-25 paid 2026-11-25',
      start: '2026-11-25',
    });
  });

  it('the same on Sun 25 Oct itself, payday', () => {
    expect(daysText({ series: typed, today: '2026-10-25', holidays: englandAndWales })).toEqual({
      gone: '2026-10-25 paid 2026-10-23',
      first: '2026-11-25 paid 2026-11-25',
      start: '2026-11-25',
    });
  });

  it('on Fri 23 Oct, the early day itself, the pay comes today: nothing is passed over', () => {
    const result = startFromToday({
      series: typed,
      today: '2026-10-23',
      holidays: englandAndWales,
    });
    expect(result.gone).toBeNull();
    expect(result.first).toEqual({ originalDate: '2026-10-25', date: '2026-10-23' });
    expect(result.series).toBe(typed);
  });

  it('the engine refuses the pay as typed, takes the one planned from Wed 25 Nov, and every later payday is the same', () => {
    const start = build([
      addAccount(
        '2026-10-24',
        account('current', { name: 'Current account' }),
        balanceUpdate('current', '267.54', '2026-10-24', '2026-10-24T10:00:00Z'),
      ),
    ]).records;
    const input = inputFor(start, '2026-10-24');
    const command = (one: Series) => {
      const { familyId: _f, familyCreatedAt: _c, ...fields } = one;
      return { kind: 'add-payment' as const, series: fields, madeAt: '2026-10-24T10:00:01Z' };
    };
    expect(() => editPlan(input, command(typed))).toThrow(
      'its next payment lands on 2026-10-23, before today. Choose the one after it.',
    );
    const { series: planned } = startFromToday({
      series: typed,
      today: '2026-10-24',
      holidays: input.holidays,
    });
    expect(() => editPlan(input, command(planned))).not.toThrow();
    const window = { holidays: englandAndWales, from: '2026-10-24', to: '2027-03-31' };
    const dates = (one: Series) =>
      workOutPayments({ ...window, series: [one] }).map(
        (p) => `${p.originalDate} ${p.date} ${p.amount}`,
      );
    // Christmas Day is a Friday, so December's pay comes on Thu 24 Dec.
    expect(dates(planned)).toEqual([
      '2026-11-25 2026-11-25 190000',
      '2026-12-25 2026-12-24 190000',
      '2027-01-25 2027-01-25 190000',
      '2027-02-25 2027-02-25 190000',
      '2027-03-25 2027-03-25 190000',
    ]);
    expect(dates(planned)).toEqual(dates(typed));
  });
});

describe('every way setup asks how often, set up on Sat 24 Oct 2026 with Sun 25 Oct as the next payday', () => {
  const cases: [string, Schedule, string][] = [
    ['every week', weekly(1), '2026-11-01 paid 2026-10-30'],
    ['every 2 weeks', weekly(2), '2026-11-08 paid 2026-11-06'],
    ['every 4 weeks', weekly(4), '2026-11-22 paid 2026-11-20'],
    ['monthly on a date', monthlyOn(25), '2026-11-25 paid 2026-11-25'],
    [
      'monthly on the last Sunday',
      { kind: 'monthly', every: 1, on: { kind: 'weekday', weekday: 7, position: 'last' } },
      '2026-11-29 paid 2026-11-27',
    ],
    ['it changes: a weekly estimate', { kind: 'irregular' }, '2026-11-01 paid 2026-10-30'],
  ];
  for (const [often, schedule, first] of cases) {
    it(`${often}: paid early on Fri 23 Oct, so the plan starts with ${first}`, () => {
      expect(
        daysText({
          series: pay('2026-10-25', schedule),
          today: '2026-10-24',
          holidays: englandAndWales,
        }),
      ).toEqual({ gone: '2026-10-25 paid 2026-10-23', first, start: first.slice(0, 10) });
    });
  }

  it('the last working day of the month never lands before the day typed: Fri 30 Oct stays', () => {
    const lastWorkingDay = pay('2026-10-30', {
      kind: 'monthly',
      every: 1,
      on: { kind: 'last-working-day' },
    });
    for (const today of ['2026-10-26', '2026-10-30']) {
      const result = startFromToday({ series: lastWorkingDay, today, holidays: englandAndWales });
      expect(result.gone).toBeNull();
      expect(result.first).toEqual({ originalDate: '2026-10-31', date: '2026-10-30' });
    }
  });

  it('pay that keeps its date, or moves to the working day after, is never passed over', () => {
    for (const holidayRule of ['keep', 'working-day-after'] as HolidayRule[]) {
      const result = startFromToday({
        series: pay('2026-10-25', weekly(1), { holidayRule }),
        today: '2026-10-24',
        holidays: englandAndWales,
      });
      expect(result.gone).toBeNull();
      expect(result.series.start).toBe('2026-10-25');
    }
  });
});

/** The working day on or before a day, counting weekends only. */
function fridayIfWeekend(day: number): number {
  const weekday = new Date(day * 86_400_000).getUTCDay(); // 0 Sunday, 6 Saturday
  return weekday === 6 ? day - 1 : weekday === 0 ? day - 2 : day;
}

describe('set up on every day of the week, with a payday on every day of the week (weekends only)', () => {
  // Mon 19 Oct to Sun 25 Oct 2026.
  const week = Array.from({ length: 7 }, (_, i) => formatDate(addDays(parseDate('2026-10-19'), i)));
  const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const schedules: [string, (typed: string) => Schedule, (typed: number) => number][] = [
    ['every week', () => weekly(1), (typed) => typed + 7],
    ['every 2 weeks', () => weekly(2), (typed) => typed + 14],
    ['every 4 weeks', () => weekly(4), (typed) => typed + 28],
    ['it changes', () => ({ kind: 'irregular' }), (typed) => typed + 7],
    [
      'monthly on a date',
      (typed) => monthlyOn(Number(typed.slice(8))),
      (typed) => {
        const date = new Date(typed * 86_400_000);
        return (
          Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()) / 86_400_000
        );
      },
    ],
  ];
  for (const [often, scheduleOf, nextOf] of schedules) {
    for (const [t, today] of week.entries()) {
      it(`${often}, set up on ${names[t]} ${today}`, () => {
        const seen: string[] = [];
        for (let ahead = 0; ahead < 7; ahead += 1) {
          // The next payday typed: today or one of the 6 days after it.
          const typedDay = addDays(parseDate(today), ahead);
          const typed = formatDate(typedDay);
          const result = startFromToday({
            series: pay(typed, scheduleOf(typed)),
            today,
            holidays: noBankHolidays,
          });
          const lands = fridayIfWeekend(typedDay);
          if (lands >= parseDate(today)) {
            // It comes today or later: planned as typed.
            expect(result.gone).toBeNull();
            expect(result.first?.date).toBe(formatDate(lands));
            expect(result.series.start).toBe(typed);
          } else {
            // A weekend payday paid on a Friday that has gone: the next one.
            const next = nextOf(typedDay);
            expect(result.gone).toEqual({ originalDate: typed, date: formatDate(lands) });
            expect(result.first).toEqual({
              originalDate: formatDate(next),
              date: formatDate(fridayIfWeekend(next)),
            });
            expect(result.series.start).toBe(formatDate(next));
            seen.push(names[(t + ahead) % 7] ?? '');
          }
        }
        // Only on a Saturday or Sunday, for a payday that weekend.
        const weekend = { Sat: ['Sat', 'Sun'], Sun: ['Sun'] } as Record<string, string[]>;
        expect(seen).toEqual(weekend[names[t] ?? ''] ?? []);
      });
    }
  }
});

describe('around bank holidays (England and Wales)', () => {
  it('Christmas 2026: pay due Mon 28 Dec is paid on Thu 24 Dec; set up Fri 25 to Mon 28 Dec, the plan starts Thu 28 Jan', () => {
    const typed = pay('2026-12-28', monthlyOn(28));
    for (const today of ['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28']) {
      expect(daysText({ series: typed, today, holidays: englandAndWales })).toEqual({
        gone: '2026-12-28 paid 2026-12-24',
        first: '2027-01-28 paid 2027-01-28',
        start: '2027-01-28',
      });
    }
    // On Thu 24 Dec itself, it comes today.
    expect(
      startFromToday({ series: typed, today: '2026-12-24', holidays: englandAndWales }).gone,
    ).toBeNull();
  });

  it('New Year 2027: pay on the 1st is paid on Thu 31 Dec; set up on Fri 1 Jan, the plan starts Mon 1 Feb', () => {
    expect(
      daysText({
        series: pay('2027-01-01', monthlyOn(1)),
        today: '2027-01-01',
        holidays: englandAndWales,
      }),
    ).toEqual({
      gone: '2027-01-01 paid 2026-12-31',
      first: '2027-02-01 paid 2027-02-01',
      start: '2027-02-01',
    });
    // Weekly on Fridays: Fri 1 Jan is a bank holiday, so the next one, Fri 8 Jan.
    expect(
      daysText({
        series: pay('2027-01-01', weekly(1)),
        today: '2027-01-01',
        holidays: englandAndWales,
      }),
    ).toEqual({
      gone: '2027-01-01 paid 2026-12-31',
      first: '2027-01-08 paid 2027-01-08',
      start: '2027-01-08',
    });
  });

  it('Easter 2027: pay due Easter Monday, Mon 29 Mar, is paid on Thu 25 Mar; set up Good Friday to Easter Monday, the plan starts Mon 5 Apr', () => {
    const typed = pay('2027-03-29', weekly(1));
    for (const today of ['2027-03-26', '2027-03-27', '2027-03-28', '2027-03-29']) {
      expect(daysText({ series: typed, today, holidays: englandAndWales })).toEqual({
        gone: '2027-03-29 paid 2027-03-25',
        first: '2027-04-05 paid 2027-04-05',
        start: '2027-04-05',
      });
    }
    expect(
      startFromToday({ series: typed, today: '2027-03-25', holidays: englandAndWales }).gone,
    ).toBeNull();
  });
});

describe('every payday after the one passed over keeps its day and amount', () => {
  it("a pattern carries on at the same step: Sam's rota from Sun 25 Oct starts with £618.46 on Fri 30 Oct", () => {
    const rota = pay('2026-10-25', weekly(1), {
      amount: pounds('452.17'),
      amountCycle: ['452.17', '618.46', '469.06', '592.17'].map((amount) => pounds(amount)),
      cycleOffset: 0,
    });
    const { series: planned } = startFromToday({
      series: rota,
      today: '2026-10-24',
      holidays: englandAndWales,
    });
    expect(planned).toMatchObject({ start: '2026-11-01', cycleOffset: 1 });
    const window = { holidays: englandAndWales, from: '2026-10-24', to: '2026-11-30' };
    const amounts = (one: Series) =>
      workOutPayments({ ...window, series: [one] }).map((p) => `${p.date} ${p.amount}`);
    expect(amounts(planned)).toEqual([
      '2026-10-30 61846',
      '2026-11-06 46906',
      '2026-11-13 59217',
      '2026-11-20 45217',
      '2026-11-27 61846',
    ]);
    expect(amounts(planned)).toEqual(amounts(rota));
  });

  it('"after 3 payments" leaves 2, with the different last amount still on the last', () => {
    const three = pay('2026-10-25', weekly(1), {
      end: { kind: 'after', payments: 3 },
      lastAmount: pounds('100.00'),
    });
    const { series: planned } = startFromToday({
      series: three,
      today: '2026-10-24',
      holidays: englandAndWales,
    });
    expect(planned.end).toEqual({ kind: 'after', payments: 2 });
    const window = { holidays: englandAndWales, from: '2026-10-24', to: '2026-12-31' };
    expect(
      workOutPayments({ ...window, series: [planned] }).map((p) => `${p.date} ${p.amount}`),
    ).toEqual(['2026-10-30 190000', '2026-11-06 10000']);
  });

  it('a payment that happens once has nothing after it: no first payment', () => {
    const once = pay('2026-10-25', { kind: 'once' });
    const result = startFromToday({ series: once, today: '2026-10-24', holidays: englandAndWales });
    expect(result.gone).toEqual({ originalDate: '2026-10-25', date: '2026-10-23' });
    expect(result.first).toBeNull();
  });

  it('refuses a next payment before today, as adding a payment does (D150)', () => {
    expect(() =>
      startFromToday({
        series: pay('2026-10-23', weekly(1)),
        today: '2026-10-24',
        holidays: englandAndWales,
      }),
    ).toThrow(expect.objectContaining({ code: 'payment-before-today' }));
  });
});

describe('the "It\'s payday" card on a weekend payday (D785)', () => {
  /** A plan set up on `today`, with £267.54 and Pay from `start`, the main pay. */
  function planFrom(today: string, start: Series) {
    return build(
      [
        addAccount(
          today,
          account('current', { name: 'Current account' }),
          balanceUpdate('current', '267.54', today, `${today}T10:00:00Z`),
        ),
        addPayment(today, { ...start, familyCreatedAt: `${today}T10:00:01Z` }),
        chooseMainPay(today, 'pay'),
      ],
      emptyPlan,
    ).records;
  }
  const at = (records: ReturnType<typeof planFrom>, day: string) => {
    const input = { ...inputFor(records, day), to: formatDate(addDays(parseDate(day), 120)) };
    return workOutPayday(input, workOutPlan(input), 'current');
  };

  it('weekly pay due on Sundays, set up on Sat 24 Oct: no card until Fri 30 Oct, when Sun 1 Nov is paid', () => {
    const { series: planned } = startFromToday({
      series: pay('2026-10-25', weekly(1), { amount: pounds('520.00') }),
      today: '2026-10-24',
      holidays: englandAndWales,
    });
    const records = planFrom('2026-10-24', planned);
    for (const day of ['2026-10-24', '2026-10-25', '2026-10-29', '2026-10-31', '2026-11-01']) {
      expect(at(records, day)).toBeNull();
    }
    expect(at(records, '2026-10-30')).toMatchObject({
      date: '2026-10-30',
      cameIn: pounds('520.00'),
      pay: [{ originalDate: '2026-11-01', isEstimate: true }],
      until: '2026-11-06',
    });
  });

  it('set up on Fri 23 Oct, the early day itself, the card is there that day', () => {
    const records = planFrom(
      '2026-10-23',
      pay('2026-10-25', weekly(1), { amount: pounds('520.00') }),
    );
    expect(at(records, '2026-10-23')).toMatchObject({
      date: '2026-10-23',
      cameIn: pounds('520.00'),
      pay: [{ originalDate: '2026-10-25' }],
      until: '2026-10-30',
    });
  });

  it("Sam's £1,900 on the 25th, set up on Sat 24 Oct: the first card is on Wed 25 Nov, and December's on Thu 24 Dec", () => {
    const { series: planned } = startFromToday({
      series: pay('2026-10-25', monthlyOn(25)),
      today: '2026-10-24',
      holidays: englandAndWales,
    });
    const records = planFrom('2026-10-24', planned);
    expect(at(records, '2026-10-24')).toBeNull();
    expect(at(records, '2026-11-25')).toMatchObject({
      cameIn: pounds('1900.00'),
      until: '2026-12-24',
    });
    expect(at(records, '2026-12-24')).toMatchObject({
      pay: [{ originalDate: '2026-12-25' }],
      until: '2027-01-25',
    });
    expect(at(records, '2026-12-25')).toBeNull();
  });
});
