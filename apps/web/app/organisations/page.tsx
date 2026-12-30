import type { Metadata } from 'next';
import { OrganisationsScreen } from '../../components/OrganisationsScreen.tsx';
import { strings } from '../../strings/en-GB.ts';

export const metadata: Metadata = {
  title: strings.organisations.heading,
  description: strings.organisations.purpose,
};

export default function OrganisationsPage() {
  return <OrganisationsScreen />;
}
