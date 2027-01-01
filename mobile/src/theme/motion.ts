import type { ThemeId } from './tokens';

export interface MotionSpec {
  name: string;
  description: string;
  english: string;
  duration: number;
  stagger: number;
  press: number;
  digits: number;
  shift: 'up' | 'down' | 'left' | 'right' | 'fade' | 'pop';
  radius: number;
  easing: (t: number) => number;
  screen: 'fade' | 'slide_from_right' | 'slide_from_bottom' | 'fade_from_bottom';
}

const smooth = (v: number) => v * v * (3 - 2 * v);

// Coordinates are fractions of the available space. The same motion fits a key or a gauge.
type Frame = [time: number, x: number, y: number, rotation: number, size: number];
export const travel: Record<ThemeId, Frame[]> = {
  vinyl: [[0,.15,.58,-125,.7],[.3,.36,.5,36,1],[.7,.57,.46,170,1.14],[1,.74,.46,216,1]],
  moon: [[0,-.1,.85,-28,.62],[.27,.23,.47,-21,.9],[.6,.63,.31,6,1],[1,1.12,.49,23,.68]],
  arcade: [[0,.24,.88,0,.8],[.19,.24,.88,0,.8],[.2,.38,.65,0,1],[.39,.38,.65,0,1],
    [.4,.52,.42,0,1],[.59,.52,.42,0,1],[.6,.66,.25,0,.87],[.8,.66,.25,0,.87],[1,.84,.14,0,.55]],
  butter: [[0,.29,.79,-25,.68],[.31,.44,.29,0,1.16],[.57,.56,.64,24,.88],[.76,.62,.45,36,1.07],[1,.69,.69,58,.82]],
  christmas: [[0,.38,-.07,-28,.9],[.3,.57,.26,8,1],[.6,.44,.55,-12,.98],[.91,.62,.83,19,.85],[1,.62,.83,22,.7]],
  qing: [[0,.41,.77,40,.36],[.34,.4,.61,0,.87],[.74,.53,.43,-21,1.12],[1,.64,.28,-16,1.1]],
  graphite: [[0,-.12,.5,0,1],[.59,.51,.5,0,1],[.76,.72,.5,0,1],[1,.72,.5,0,1]],
  warm: [[0,.5,1.23,0,.65],[.44,.5,.66,16,1],[.8,.5,.47,22,1.27],[1,.5,.43,24,1.53]],
  ocean: [[0,.43,1.08,-12,.72],[.28,.57,.72,16,1.05],[.62,.33,.47,-12,.92],[1,.68,-.12,23,.64]],
  sakura: [[0,.26,-.08,-80,.84],[.26,.55,.24,-15,1],[.52,.68,.46,48,.82],[.8,.4,.68,102,1.12],[1,.31,.94,158,.78]],
  night: [[0,-.25,.04,0,.5],[.58,.68,.57,0,1],[.8,.92,.7,0,.72],[1,1.14,.81,0,.34]],
};

// Motion belongs to the theme, even when the pet and accent are changed separately.
export const themeMotion: Record<ThemeId, MotionSpec> = {
  vinyl: {
    name: '唱片回旋', description: '唱纹旋转，慢慢停下。', english: 'Spinning grooves',
    duration: 960, stagger: 64, press: .052, digits: 260, shift: 'right', radius: 22, screen: 'slide_from_right',
    easing: v => 1 - (1 - v) ** 2.4,
  },
  moon: {
    name: '月下投递', description: '信封划过弧线，星光淡去。', english: 'Moonlit mail',
    duration: 1040, stagger: 72, press: .034, digits: 295, shift: 'up', radius: 20, screen: 'fade_from_bottom',
    easing: v => (1 - Math.cos(Math.PI * v)) / 2,
  },
  arcade: {
    name: '像素蓄能', description: '能量逐格点亮，方块向上跳跃。', english: 'Pixel charge',
    duration: 570, stagger: 46, press: .075, digits: 174, shift: 'pop', radius: 5, screen: 'fade',
    easing: v => Math.round(v * 8) / 8,
  },
  butter: {
    name: '黄油回弹', description: '奶油边缘回弹，饼干碎屑轻轻落下。', english: 'Cookie bounce',
    duration: 780, stagger: 68, press: .085, digits: 310, shift: 'pop', radius: 16, screen: 'slide_from_bottom',
    easing: v => 1 + 2.48 * (v - 1) ** 3 + 1.48 * (v - 1) ** 2,
  },
  christmas: {
    name: '雪落窗台', description: '雪花随风飘落，窗沿点亮。', english: 'Drifting snow',
    duration: 1250, stagger: 77, press: .04, digits: 285, shift: 'down', radius: 15, screen: 'fade',
    easing: v => .22 * v + .78 * smooth(v),
  },
  qing: {
    name: '新叶舒展', description: '叶片向上展开，水面轻轻荡开。', english: 'Unfurling leaf',
    duration: 690, stagger: 38, press: .027, digits: 212, shift: 'up', radius: 13, screen: 'slide_from_right',
    easing: v => 1 - (1 - v) ** 2,
  },
  graphite: {
    name: '刻度就位', description: '细线沿刻度滑行，到位即停。', english: 'Precision glide',
    duration: 410, stagger: 18, press: .012, digits: 152, shift: 'left', radius: 7, screen: 'fade',
    easing: v => v < .8 ? v * 1.1 : .88 + .12 * (1 - ((1 - v) / .2) ** 2),
  },
  warm: {
    name: '日出', description: '太阳升起，暖光向两侧铺开。', english: 'Rising sun',
    duration: 920, stagger: 59, press: .046, digits: 274, shift: 'up', radius: 19, screen: 'fade_from_bottom',
    easing: v => Math.sin(v * Math.PI / 2),
  },
  ocean: {
    name: '潮汐', description: '波浪错开起伏，气泡浮向水面。', english: 'Rolling tides',
    duration: 1120, stagger: 86, press: .038, digits: 302, shift: 'left', radius: 14, screen: 'slide_from_right',
    easing: v => smooth(v) + Math.sin(3 * Math.PI * v) * v * (1 - v) * .42,
  },
  sakura: {
    name: '落樱', description: '花瓣左右回旋，缓缓飘落。', english: 'Falling petals',
    duration: 1160, stagger: 83, press: .06, digits: 330, shift: 'down', radius: 23, screen: 'fade_from_bottom',
    easing: v => .45 * (1 - (1 - v) ** 3) + .55 * smooth(v),
  },
  night: {
    name: '流星掠影', description: '一道细光斜掠夜空，留下一点星芒。', english: 'Meteor trail',
    duration: 720, stagger: 32, press: .021, digits: 185, shift: 'fade', radius: 11, screen: 'fade',
    easing: v => 1 - (1 - v) ** 4,
  },
};
