// A list of names in words, from the strings file: "Food", "Food and
// Treats", "Food, Petrol and Treats".

import { strings } from '../strings/en-GB.ts';

export function namesWords(names: readonly string[]): string {
  return strings.names(names);
}
