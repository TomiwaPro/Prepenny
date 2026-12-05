import type { Metadata } from 'next';
import { AccountCard } from '../../../components/AccountCard.tsx';
import { ColourChoice } from '../../../components/ColourChoice.tsx';
import { HelpMoreCard } from '../../../components/HelpMoreCard.tsx';
import { InstallMoreCard } from '../../../components/InstallMoreCard.tsx';
import { MoreLinks } from '../../../components/MoreLinks.tsx';
import { RemindersCard } from '../../../components/RemindersCard.tsx';
import { SecurityCard } from '../../../components/SecurityCard.tsx';
import { SimplePage } from '../../../components/SimplePage.tsx';
import { StartAgain } from '../../../components/StartAgain.tsx';
import { SubscriptionCard } from '../../../components/SubscriptionCard.tsx';
import { YourDataCard } from '../../../components/YourDataCard.tsx';
import { strings } from '../../../strings/en-GB.ts';

export const metadata: Metadata = { title: strings.more.heading };

export default function MorePage() {
  return (
    <SimplePage heading={strings.more.heading} purpose={strings.more.purpose}>
      <MoreLinks />
      <AccountCard />
      <SubscriptionCard />
      <RemindersCard />
      <SecurityCard />
      <YourDataCard />
      <InstallMoreCard />
      <HelpMoreCard />
      <ColourChoice />
      <StartAgain />
    </SimplePage>
  );
}
