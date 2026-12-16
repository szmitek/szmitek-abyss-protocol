import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { reviewSharedVault, type SharedVault } from '../domain/sharedVault.ts';

interface Inbox { take(): string | null }

function getInbox(): Inbox | null {
  if (Platform?.OS !== 'android') return null;
  // Keep Expo Go and non-native simulations usable without the local module.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { requireOptionalNativeModule } = require('expo') as typeof import('expo');
  return requireOptionalNativeModule<Inbox>('AbyssVaultInbox');
}

export function useVaultShare(hydrated: boolean, blocked: boolean, open: (value: boolean) => void) {
  const [delivery, setDelivery] = useState<{ sequence: number; preview: SharedVault | null }>({ sequence: 0, preview: null });
  useEffect(() => {
    if (!hydrated) return;
    const inbox = getInbox();
    if (!inbox) return;
    const receive = () => {
      const text = inbox.take();
      if (text == null || blocked) return;
      const preview = reviewSharedVault(text);
      // Remount even for a rejection, invalidating an earlier picker result or preview.
      setDelivery(previous => ({ sequence: previous.sequence + 1, preview }));
      open(true);
    };
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') receive();
    });
    receive();
    return () => subscription.remove();
  }, [hydrated, blocked, open]);
  // The newly mounted screen owns the preview. Do not replay it on manual re-entry.
  useEffect(() => {
    if (delivery.preview) setDelivery(current => current === delivery ? { ...current, preview: null } : current);
  }, [delivery]);
  return delivery;
}
