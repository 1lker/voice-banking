import { AccountSettings } from '@/features/settings/components/account-settings';

export const metadata = {
  title: 'Dashboard: Account settings'
};

export default async function Page() {
  return <AccountSettings />;
}
