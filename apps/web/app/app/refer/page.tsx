import type { Metadata } from 'next';
import { ReferScreen } from '../../../components/ReferScreen.tsx';
import { strings } from '../../../strings/en-GB.ts';

export const metadata: Metadata = { title: strings.refer.heading };

export default function Page() {
  return <ReferScreen />;
}
