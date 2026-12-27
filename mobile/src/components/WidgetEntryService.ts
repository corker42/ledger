import { requireOptionalNativeModule } from 'expo';

export const entryService = requireOptionalNativeModule<{
  pinWidget: () => Promise<boolean>;
  consumeQuick: () => boolean;
  scanReceipt: (uri: string) => Promise<string>;
  dictate: () => Promise<string | null>;
}>('LedgerPlace');
