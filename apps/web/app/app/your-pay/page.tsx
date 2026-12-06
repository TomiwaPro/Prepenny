import type { Metadata } from 'next';
import { YourPayScreen } from '../../../components/YourPayScreen.tsx';
import { strings } from '../../../strings/en-GB.ts';

export const metadata: Metadata = { title: strings.yourPay.heading };

export default function Page() {
  return <YourPayScreen />;
}
