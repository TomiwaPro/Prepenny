'use client';

// The sheets Home opens, each fetched the first time it's opened, or once
// Home's figures are on screen, whichever comes first (step 4p, D720). Their
// code was most of what Home waited for on a first visit. Each is the same
// sheet as before; only when its code arrives has changed.

import type { ComponentProps } from 'react';
import type { AccountSheet as AccountSheetNow } from './AccountSheet.tsx';
import type { AddPaymentSheet as AddPaymentSheetNow } from './AddPaymentSheet.tsx';
import type { BudgetSheet as BudgetSheetNow } from './BudgetSheet.tsx';
import type { EditSheet as EditSheetNow } from './EditSheet.tsx';
import { type LaterPart, later } from './Later.tsx';
import type { OvertimeSheet as OvertimeSheetNow } from './OvertimeSheet.tsx';
import { SomethingWrongSheet } from './SomethingWrong.tsx';
import type { SpentSheet as SpentSheetNow } from './SpentSheet.tsx';
import type { Tour as TourNow } from './Tour.tsx';
import type { UpdateBalanceSheet as UpdateBalanceSheetNow } from './UpdateBalanceSheet.tsx';

type Open = { readonly open: boolean };
const isOpen = (props: Open) => props.open;

export const UpdateBalanceSheet = later<ComponentProps<typeof UpdateBalanceSheetNow>>(
  () => import('./UpdateBalanceSheet.tsx').then((part) => part.UpdateBalanceSheet),
  isOpen,
);

export const AddPaymentSheet = later<ComponentProps<typeof AddPaymentSheetNow>>(
  () => import('./AddPaymentSheet.tsx').then((part) => part.AddPaymentSheet),
  isOpen,
);

export const SpentSheet = later<ComponentProps<typeof SpentSheetNow>>(
  () => import('./SpentSheet.tsx').then((part) => part.SpentSheet),
  isOpen,
);

export const BudgetSheet = later<ComponentProps<typeof BudgetSheetNow>>(
  () => import('./BudgetSheet.tsx').then((part) => part.BudgetSheet),
  isOpen,
);

export const OvertimeSheet = later<ComponentProps<typeof OvertimeSheetNow>>(
  () => import('./OvertimeSheet.tsx').then((part) => part.OvertimeSheet),
  isOpen,
);

export const AccountSheet = later<ComponentProps<typeof AccountSheetNow>>(
  () => import('./AccountSheet.tsx').then((part) => part.AccountSheet),
  isOpen,
);

/** A payment's sheet, open while a row is chosen. */
export const EditSheet = later<ComponentProps<typeof EditSheetNow>>(
  () => import('./EditSheet.tsx').then((part) => part.EditSheet),
  (props) => props.row !== null,
);

/**
 * The tour of Home (D597). It listens itself for being started, from its
 * card or from More, so it's fetched as soon as Home's figures are on
 * screen; until then nothing can start it.
 */
export const Tour = later<ComponentProps<typeof TourNow>>(
  () => import('./Tour.tsx').then((part) => part.Tour),
  () => true,
);

/**
 * Everything Home can open, fetched once its figures are on screen
 * (`useWarmUp`): its own sheets and Something looks wrong's, at the end of
 * every screen.
 */
export const HOME_SHEETS: readonly LaterPart<never>[] = [
  EditSheet,
  SomethingWrongSheet,
  UpdateBalanceSheet,
  AddPaymentSheet,
  SpentSheet,
  OvertimeSheet,
  BudgetSheet,
  AccountSheet,
] as unknown as readonly LaterPart<never>[];

/** A payment's sheet alone, for Coming up and a debt's page. */
export const SCREEN_SHEETS: readonly LaterPart<never>[] = [
  EditSheet,
] as unknown as readonly LaterPart<never>[];
