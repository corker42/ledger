import { readYear } from './repo';

export async function initialMonth(active:number|null) {
  if (active === null) return null;
  try {
    const batch=await readYear();
    return batch?.ledger === active ? '2025-12' : null;
  } catch {
    return null;
  }
}
