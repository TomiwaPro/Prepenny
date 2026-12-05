import type { Metadata } from 'next';
import { SubscriptionScreen } from '../../../components/SubscriptionScreen.tsx';
import { strings } from '../../../strings/en-GB.ts';

export const metadata: Metadata = { title: strings.billing.heading };

export default function Page() {
  return <SubscriptionScreen />;
}
