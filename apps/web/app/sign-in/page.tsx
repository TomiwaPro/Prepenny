import type { Metadata } from 'next';
import { SignInScreen } from '../../components/SignInScreen.tsx';
import { strings } from '../../strings/en-GB.ts';

export const metadata: Metadata = {
  // One page for both, so its title says both (WCAG 2.4.2, step 4o, D710).
  title: strings.signIn.pageTitle,
  description: strings.signIn.signInPurpose,
};

export default function SignInPage() {
  return <SignInScreen />;
}
