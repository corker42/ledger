import React, { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { entryService } from './WidgetEntryService';
import AddTransactionSheet from './AddTransactionSheet';

// Mounted inside the app lock gate. A launch requests a blank form, never a write.
export function WidgetEntry({canConsume}:{canConsume:()=>boolean}) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const check = () => {
      if (canConsume() && entryService?.consumeQuick()) setVisible(true);
    };
    const listener = AppState.addEventListener('change', check);
    const focus = AppState.addEventListener('focus', check);
    check();
    return () => { listener.remove(); focus.remove(); };
  }, [canConsume]);
  return visible ? <AddTransactionSheet visible onClose={() => setVisible(false)} /> : null;
}
