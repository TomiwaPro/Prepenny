// The take-home pay calculator (brief 4.15, step 2g): the owner's step 2g
// tests 3 and 5 on the calculator's own figures, as well as on the public
// page. Test 4, adding the result to the plan, went in step 5b-4 (D855).
// Brief 8.6's payslips, paid on Fridays 2 and 9 Oct 2026 (D6).

import { formatPounds } from '@prepenny/engine';
import { describe, expect, it } from 'vitest';
import {
  blankCalculator,
  blankPayslip,
  type CalculatorForm,
  checkPayslipForm,
  periodOf,
  workOutCalculator,
} from '../../lib/pay-calculator.ts';

const name = (kind: string) => (kind === 'basic' ? 'Basic' : kind);
const pounds = (amount: number) => formatPounds(amount);

/** Week 26's settings and lines (brief 8.6), with the year so far from week 25's payslip. */
function week26(payDate: string): CalculatorForm {
  const blank = blankCalculator(payDate);
  return {
    ...blank,
    lines: [{ key: 'basic', kind: 'basic', hours: '34.5', rate: '12.71' }],
    extras: [{ key: 'premium', name: 'Shift premium', amount: '114.69' }],
    taxCode: '1257L',
    basis: 'cumulative',
    frequency: 'weekly',
    pension: true,
    pensionPercent: '4',
    pensionLower: '120',
    pensionUpper: '967',
    pensionWhen: 'before-tax',
    soFarPeriod: '25',
    grossSoFar: '7927.57',
    taxSoFar: '375.80',
  };
}

describe('test 3: week 26 from brief 8.6', () => {
  it('on Fri 30 Oct, the next payday: gross £553.19, tax £58.80, NI £24.89, pension £17.33, take-home £452.17', () => {
    const worked = workOutCalculator(week26('2026-10-30'), name);
    if (!worked.ok) throw new Error('It should work out.');
    const { result } = worked;
    expect(result.period).toBe(30);
    expect(
      [result.gross, result.tax, result.nationalInsurance, result.pension, result.takeHome].map(
        pounds,
      ),
    ).toEqual(['553.19', '58.80', '24.89', '17.33', '452.17']);
    // The last payslip is from week 25, so weeks 26 to 29 count as this pay (D124).
    expect([result.isEstimate, result.estimateReason]).toEqual([true, 'year-so-far-earlier']);
  });

  it('on Fri 2 Oct, tax week 26 itself, the same figures, and exact', () => {
    const worked = workOutCalculator(week26('2026-10-02'), name);
    if (!worked.ok) throw new Error('It should work out.');
    const { result } = worked;
    expect(result.period).toBe(26);
    expect(
      [result.gross, result.tax, result.nationalInsurance, result.pension, result.takeHome].map(
        pounds,
      ),
    ).toEqual(['553.19', '58.80', '24.89', '17.33', '452.17']);
    expect(result.isEstimate).toBe(false);
    // As week 26's payslip shows them after it (brief 8.6).
    expect([pounds(result.grossForTaxSoFar), pounds(result.taxPaidSoFar)]).toEqual([
      '8463.43',
      '434.60',
    ]);
  });

  it('without the year so far, says it is an estimate', () => {
    const form = { ...week26('2026-10-02'), grossSoFar: '', taxSoFar: '' };
    const worked = workOutCalculator(form, name);
    if (!worked.ok) throw new Error('It should work out.');
    expect([worked.result.isEstimate, worked.result.estimateReason]).toEqual([
      true,
      'no-year-so-far',
    ]);
  });

  it('says which box needs a change', () => {
    const form: CalculatorForm = {
      ...week26('2026-10-30'),
      taxCode: '1257Q',
      soFarPeriod: '31',
      taxSoFar: '',
      lines: [{ key: 'basic', kind: 'basic', hours: 'lots', rate: '12.71' }],
    };
    const worked = workOutCalculator(form, name);
    expect(worked.ok).toBe(false);
    expect(worked.ok === false && 'errors' in worked ? worked.errors : null).toEqual({
      taxCode: 'taxCodeError',
      'hours-basic': 'hoursError',
      taxSoFar: 'soFarBoth',
    });
    expect(periodOf('2027-04-06', 'weekly')).toBeNull();
  });
});

describe("test 5: Check my payslip on week 27's payslip, with tax as £105.40 instead of £105.20", () => {
  const form: CalculatorForm = {
    ...week26('2026-10-09'),
    lines: [{ key: 'basic', kind: 'basic', hours: '46', rate: '12.71' }],
    extras: [{ key: 'premium', name: 'Shift premium', amount: '210.23' }],
    soFarPeriod: '26',
    grossSoFar: '8463.43',
    taxSoFar: '434.60',
  };

  it('lists only tax, 20p different', () => {
    const worked = workOutCalculator(form, name);
    if (!worked.ok) throw new Error('It should work out.');
    const checked = checkPayslipForm(worked.input, {
      ...blankPayslip,
      gross: '794.89',
      pension: '27.00',
      tax: '105.40',
      nationalInsurance: '44.23',
      takeHome: '618.46',
      grossForTaxSoFar: '9231.32',
      taxPaidSoFar: '539.80',
    });
    expect(checked).toEqual({
      ok: true,
      differences: [{ figure: 'tax', expected: 10520, onPayslip: 10540, difference: 20 }],
    });
  });

  it("doesn't list a 1p difference in National Insurance or take-home pay (D140)", () => {
    const worked = workOutCalculator(form, name);
    if (!worked.ok) throw new Error('It should work out.');
    const checked = checkPayslipForm(worked.input, {
      ...blankPayslip,
      nationalInsurance: '44.24',
      takeHome: '618.45',
      pension: '27.01',
    });
    expect(checked.ok && checked.differences.map((one) => one.figure)).toEqual(['pension']);
  });

  it('says which payslip box needs a change, or that nothing was typed', () => {
    const worked = workOutCalculator(form, name);
    if (!worked.ok) throw new Error('It should work out.');
    expect(checkPayslipForm(worked.input, { ...blankPayslip, tax: 'about £100' })).toEqual({
      ok: false,
      boxes: ['tax'],
    });
    expect(checkPayslipForm(worked.input, blankPayslip)).toEqual({ ok: false, none: true });
  });
});
