import type { WORLDS } from '../../theme/tokens';

export type PetId = (typeof WORLDS)[number]['id'];
export type Reaction = 'tap' | 'again' | 'stroke' | 'hold' | 'saved' | 'goal' | 'budget';
export type TouchState = 'waiting' | 'scroll' | 'stroke' | 'hold';

export function classifyMove(dx: number, dy: number): TouchState {
  if (Math.abs(dy) >= 10) return 'scroll';
  return Math.abs(dx) >= 20 ? 'stroke' : 'waiting';
}

export function timeOfDay(hour: number) {
  if (hour >= 22 || hour < 6) return 'night';
  return hour < 10 ? 'morning' : 'day';
}

const voices: Record<PetId, Record<'tap' | 'again' | 'stroke' | 'hold', string>> = {
  vinyl: { tap: '分你一只耳机', again: '再听一首？', stroke: '尾巴也跟着摇', hold: '一起听完这首歌' },
  moon: { tap: '有一封信给你', again: '是我写的呀', stroke: '耳朵痒痒的', hold: '借你靠一会儿' },
  arcade: { tap: '啾！', again: '啾啾，接住啦', stroke: '羽毛顺好啦', hold: '在你手心歇一会儿' },
  butter: { tap: '藏了一颗瓜子', again: '这一颗给你', stroke: '呼噜呼噜', hold: '好暖和呀' },
  christmas: { tap: '叮铃，我在', again: '听见铃声了吗？', stroke: '再摸摸耳朵', hold: '分你一半围巾' },
};

export function reply(id: PetId, reaction: Reaction, hour: number): string {
  const period = timeOfDay(hour);
  if (reaction === 'goal') return '存钱目标达成啦！';
  if (reaction === 'budget') return '这个月守住预算啦';
  if (reaction === 'saved') return period === 'night' ? '记好了，晚安' : '这笔记好啦';
  if (reaction === 'tap' && period === 'morning') return '早呀，伸个懒腰';
  if (reaction === 'hold' && period === 'night') return '陪你打个盹';
  return voices[id][reaction];
}

// A goal is completed on another screen. Let the next visit home acknowledge it once.
let goalAt: number | undefined;
export function celebrateGoal() {
  goalAt = Date.now();
}

export function takeGoal() {
  const earned = goalAt;
  goalAt = undefined;
  return earned !== undefined && Date.now() - earned < 15 * 60_000;
}
