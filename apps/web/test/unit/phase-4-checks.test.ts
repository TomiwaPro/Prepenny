// What the outside review of Phase 4 found in the words (step 4q). Each test
// fails without its fix.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PlanRecords } from '@prepenny/engine';
import { describe, expect, it } from 'vitest';
import { jessAndTomPlan } from '../../../../packages/engine/test/fixtures/people.ts';
import { recordsOfFixture } from '../../e2e/journeys.ts';
import { cannotChange } from '../../lib/bank-shows.ts';
import { helpArticles } from '../../lib/help-articles.ts';
import { textsOf } from '../../lib/help-markdown.ts';
import { strings } from '../../strings/en-GB.ts';

describe('"Let support see my plan", when it is off', () => {
  const off = strings.supportAccess.off;
  const attach = strings.support.problem;

  it("doesn't promise support never sees amounts: a screenshot or plan copy the person sends shows them", () => {
    expect(off).not.toMatch(/\bnever\b/);
    // Something looks wrong can send either, and support reads both (D602, D620).
    expect(attach.picture).toBe('A screenshot');
    expect(attach.plan).toBe('A copy of my plan');
    expect(off).toContain('a screenshot');
    expect(off).toContain('a copy of your plan');
  });
});

describe('The help article on updating your balance, with "Can view only"', () => {
  const article = helpArticles().find((one) => one.slug === 'updating-your-balance');
  if (article === undefined) throw new Error('No article on updating your balance.');
  const text = textsOf(article).join(' ');

  it('says only a shared account is left out, as the app does (D686)', () => {
    // Tom, with "Can view only": a shared account's spending money is left
    // out, his own private account's is his to change (D302).
    const records: PlanRecords = recordsOfFixture(jessAndTomPlan());
    const left = cannotChange(records, {
      viewOnly: true,
      sharedAccounts: new Set(['joint']),
      lockedTo: new Map(),
    });
    const accountOf = new Map(records.series.map((one) => [one.id, one.accountId]));
    expect(left.length).toBeGreaterThan(0);
    expect(left.every((id) => accountOf.get(id) === 'joint' || id === 'food')).toBe(true);
    expect(records.series.some((one) => one.accountId === 'tom' && !left.includes(one.id))).toBe(
      true,
    );
    // So the article says the same.
    expect(text).toContain(
      "With Can view only, PrePenny says what your bank shows for a shared account, but doesn't ask. For an account of your own, it asks as usual.",
    );
    expect(
      readFileSync(
        join(import.meta.dirname, '../../../../content/help/04-updating-your-balance.md'),
        'utf8',
      ),
    ).not.toContain("PrePenny says what your bank shows, but doesn't ask.");
  });
});
