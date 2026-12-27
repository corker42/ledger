// Original hand-drawn "圣诞雪夜" icons. Regenerate with Node + sharp (build tool
// only): node scripts/christmas-icons.cjs [optional-contact-sheet.png]
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const sharp = require('sharp');

const gradients = {
  cherry: ['#ffb07c','#f4423d','#a30f27'],
  fir:    ['#8ee6ac','#16aa87','#086255'],
  gold:   ['#fffcba','#ffbc42','#d96c19'],
  amber:  ['#fff78b','#ffb137','#eb5925'],
  honey:  ['#ffcb7d','#d88440','#883516'],
  cocoa:  ['#d98156','#864230','#4a2026'],
  snow:   ['#fff','#fff9df','#a6d3d9'],
  ice:    ['#eaffff','#88dcf3','#3886b4'],
  night:  ['#618799','#2b445d','#132436'],
  lens:   ['#9afcf1','#21849c','#15385e'],
  pink:   ['#ffe3bd','#ff9b92','#de3855'],
};
const defs = Object.entries(gradients).map(([name, colors]) =>
  `<linearGradient id="${name}" x1=".24" y1="0" x2=".55" y2="1">` +
  colors.map((c,i)=>`<stop offset="${[0,.46,1][i]}" stop-color="${c}"/>`).join('') +
  '</linearGradient>').join('');

const paint = color => gradients[color] ? `url(#${color})` : color;
const edge = '#783124', cream = '#fff9df', brown = '#9e482d', dark = '#164541';
const none = 'none', white = '#fff';
const style = (fill, stroke, width=2.8) =>
  `fill="${paint(fill)}" stroke="${paint(stroke || none)}" stroke-width="${width}"`;
const p = (d,...s) => `<path d="${d}" ${style(...s)}/>`;
const l = (d,...s) => p(d, none, ...s);
const rect = (x,y,w,h,r,...s) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${style(...s)}/>`;
const dot = (x,y,r,...s) => `<circle cx="${x}" cy="${y}" r="${r}" ${style(...s)}/>`;
const oval = (x,y,rx,ry,...s) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" ${style(...s)}/>`;
const g = (transform, content) => `<g transform="${transform}">${content}</g>`;
const at = (x,y,z,angle,content) => g(`translate(${x} ${y}) rotate(${angle}) scale(${z})`,content);
const shine = (d,w=3) => l(d,'#fff5c8',w);
const star = (x,y,r,angle=0) => at(x,y,r/10,angle,
  p('M0 -10L3 -4 10 -3 5 2 6 9 0 6 -6 9 -5 2 -10 -3 -3 -4Z','gold',brown,1.4)+
  l('M-6 -2L-2 -3 0 -7',white,1.45));
const twinkle = (x,y,r) => at(x,y,r/10,0,p('M0 -11Q2 -2 9 0Q2 2 0 11Q-2 2 -9 0Q-2 -2 0 -11Z','#ffde80',cream,1));
const flake = (x,y,r,color=cream) => at(x,y,r/18,0,
  [0,60,120].map(a=>g(`rotate(${a})`,
    l('M0 -18V18M-5 -13L0 -9 5 -13M-5 13L0 9 5 13',color,3.6))).join(''));
const holly = (x,y,z=1,a=0) => at(x,y,z,a,
  [1,-1].map(k=>g(`scale(${k} 1)`,
    p('M0 1Q0 -11 8 -17Q10 -10 24 -15Q20 -6 28 -4Q21 3 14 1Q12 9 0 1Z','fir',dark,2) +
    l('M2 0L17 -8','#c0f6a8',2))).join('')+
  [[-4,3],[6,4],[1,-4]].map(([u,v])=>dot(u,v,6,'cherry',edge,1.5)+dot(u-1,v-2,1.7,cream)).join(''));
const bow = (x,y,z=1,a=0,color='cherry') => at(x,y,z,a,
  [1,-1].map(k=>g(`scale(${k} 1)`,
    p('M2 0Q9 -23 24 -19C33 -15 33 -1 21 1Q14 3 2 1Z',color,edge,2.4)+
    p('M8 -2Q19 -15 24 -10Q27 -5 17 -3Z',edge)+
    p('M0 -2Q8 -4 19 16L10 14 5 20 -4 4Z',color,edge,2)+
    shine('M12 -13Q20 -20 24 -16',2))).join('')+
  dot(0,0,7.5,'gold',edge,2));
const icing = (d,width=11) => l(d,'#8ab6b9',width+2)+l(d,cream,width)+l(d,white,width*.48);
const hat = (x,y,z=1,a=0) => at(x,y,z,a,
  p('M-29 0Q-24 -32 0 -34Q22 -35 38 -17L29 -12 22 -15 29 0Z','cherry',edge)+
  shine('M-20 -15Q-14 -26 -2 -28')+
  dot(36,-12,10,'snow',brown,2)+rect(-35,-7,68,16,9,'snow',brown,2));
const pine = (x,y,z=1,a=0) => at(x,y,z,a,
  rect(-4,-7,8,15,2,'honey',edge,2)+
  p('M0 -46L-16 -25H-10L-20 -12H-13L-22 0H22L13 -12H20L10 -25H16Z','fir',dark,2.2)+
  l('M-15 -12Q0 -6 15 -12M-11 -24Q0 -20 11 -24',cream,4)+
  dot(2,-16,3,'cherry')+dot(-8,-4,3,'gold')+dot(10,-5,3,'cherry')+
  star(0,-44,7));
const coin = (x,y,z=1,a=0) => at(x,y,z,a,
  dot(0,2,25,'amber',edge)+dot(0,-1,25,'gold',brown,2)+dot(0,-1,19,'amber','#ffe799',2)+
  l('M-20 -11Q-15 -21 -5 -23',white,3)+
  l('M-8 -12L0 -2 8 -12M-8 -2H8M-8 4H8M0 -2V12',brown,4)+
  l('M-8 -13L0 -3 8 -13M-8 -3H8M-8 3H8M0 -3V11',cream,3.2));

const icons = {
  // Navigation
  home:
    rect(80,14,16,42,3,'honey',edge)+icing('M80 14H96',8)+
    p('M21 50L60 20 99 50V97Q99 104 90 104H29Q21 104 21 97Z','cherry',edge,4)+
    l('M17 57L60 22 103 57',edge,15)+l('M17 57L60 22 103 57','honey',10)+
    icing('M11 54L55 16Q60 12 65 16L109 54',12)+
    l('M29 58V68M20 48V56M92 43V52',cream,5)+
    rect(42,57,35,47,16,'honey',edge,3)+rect(47,63,25,35,11,'amber',edge,2)+
    l('M59 65V98M47 81H72',brown,4)+star(60,41,11)+
    icing('M21 103H95',8)+pine(94,101,.79)+twinkle(20,20,8),

  list: at(61,60,1,8,
    rect(-39,-43,78,91,10,'cherry',edge,3)+rect(-32,-37,64,76,6,'snow',edge,2)+
    rect(-20,-49,40,17,6,'gold',edge)+dot(0,-47,6,'gold',edge,2)+
    [-15,3,21].map(y=>at(0,y,1,0,l('M-6 0H20',brown,5)+l('M-23 -1L-18 4 -12 -5','#05896e',4.5))).join(''))+
    at(86,74,1,32,rect(-8,-32,16,56,4,'gold',edge)+rect(-8,-33,16,12,3,'cherry',edge,2)+
      p('M-8 24L0 39 8 24Z','snow',edge,2)+l('M0 33V37',edge,3))+
    holly(27,31,.8,-20)+twinkle(103,22,8),

  stats: g('rotate(-9 60 60)',
    p('M54 18A45 45 0 1 0 97 68H54Z','cherry',edge,3.5)+
    p('M54 68L23 95A45 45 0 0 0 97 68Z','fir',dark,3)+
    p('M63 58V10A48 48 0 0 1 111 58Z','gold',edge,3.5)+
    l('M53 20V68H96M53 68L22 95',cream,4)+
    shine('M19 47Q26 30 43 26M73 18Q88 22 96 33',4)+
    flake(34,61,12)+icing('M69 12Q89 15 100 31',7))+
    star(93,85,16,12),

  mine:
    oval(60,87,36,24,'snow',dark)+
    l('M32 83L13 66M87 81L105 64M98 70L109 71','honey',6)+
    oval(60,52,31,28,'snow',dark)+
    dot(47,48,4.5,edge)+dot(72,48,4.5,edge)+
    oval(40,57,6,3.5,'pink')+oval(79,57,6,3.5,'pink')+
    p('M54 54Q57 50 69 57Q60 62 54 60Z','amber',brown,1.3)+
    l('M53 64Q59 69 65 64',edge,2.5)+
    at(80,87,1,-23,rect(-8,-18,16,36,6,'cherry',edge)+l('M-7 8H7M-7 13H7',cream,2.8))+
    l('M33 71Q60 82 87 71',edge,16)+l('M33 71Q60 82 87 71','cherry',12)+
    l('M40 69L39 77M48 71L47 80M70 72L71 80',cream,3)+dot(59,92,4,edge)+dot(59,103,3.5,edge)+
    hat(59,35,.89,-7)+holly(37,36,.5,-17)+twinkle(101,43,8),

  // Ledger and food
  book: at(60,60,1,-10,
    rect(-39,-46,78,93,10,'cocoa',edge)+rect(-36,23,73,20,8,'snow',edge,2)+
    rect(-39,-46,78,80,9,'fir',dark,3)+rect(-39,-46,15,80,7,'cherry',edge,2)+
    l('M-38 -24H-25M-38 14H-25','#ffda76',5)+
    l('M-17 -38H30V25H-17Z','#ffda76',1.8)+flake(6,-7,21)+
    p('M12 35V53L20 48 27 53V35Z','cherry',edge,1.7))+
    holly(75,25,.78,16)+twinkle(15,28,8),

  meal:
    at(75,33,1,36,rect(-5,-21,10,44,3,'gold',brown)+oval(0,-19,10,14,'gold',brown))+
    at(37,35,1,-23,rect(-4,-12,8,39,3,'gold',brown)+
      l('M-9 -26V-9Q0 1 9 -9V-26M0 -26V-10','#ffcc62',6))+
    rect(34,90,52,16,7,'gold',edge)+
    p('M10 51H110Q104 99 60 99Q16 99 10 51Z','cherry',edge,3)+
    oval(60,50,49,16,'honey',cream,6)+
    l('M24 53Q34 40 45 49T67 47T94 52','#ffeb9a',6)+holly(59,43,.73)+
    flake(60,81,12)+l('M23 67Q33 72 39 71M81 71Q90 70 97 66',cream,4)+
    twinkle(56,15,8)+twinkle(104,30,5),

  coffee: g('translate(-4 3)',
    l('M80 57C124 34 120 93 80 86',edge,16)+l('M80 57C124 34 120 93 80 86','gold',10)+
    p('M13 43H92L88 84Q86 105 53 105Q19 105 17 84Z','cherry',edge,3)+
    oval(52,43,40,15,'cocoa',cream,5)+oval(52,44,31,9,'honey')+
    l('M69 44L78 17C82 4 101 10 97 24',cream,10)+
    l('M68 34L75 37M71 24L78 27M75 15L82 18M88 9L87 16M95 22L101 20','#e43231',4)+
    dot(34,37,11,'snow')+dot(49,29,12,'snow')+dot(55,42,13,'snow')+
    holly(43,32,.72,-6)+shine('M24 60L26 78',4)+flake(54,80,17)+twinkle(18,17,8)),

  train:
    p('M35 87H85L105 110H15Z','night',dark)+
    l('M30 95H90M27 106H93','#fdce7c',4)+
    rect(19,20,82,75,18,'cherry',edge,3)+
    rect(26,37,68,32,10,'lens',dark,3)+
    l('M60 37V68','#f36748',5)+l('M41 43L33 54M52 43L40 60M78 43L69 55','#ccf6ed',3)+
    icing('M23 28Q31 17 42 18H79Q89 18 97 28',11)+
    rect(45,12,30,19,7,'gold',edge)+
    dot(34,81,8,'gold',edge)+dot(86,81,8,'gold',edge)+
    dot(60,78,11,'fir',dark,2)+dot(60,78,5,'cherry')+bow(60,70,.38)+twinkle(12,11,7)+twinkle(109,17,6),

  bag: g('rotate(5 60 60)',
    p('M22 35H98L106 98Q107 107 98 107H22Q13 107 14 98Z','fir',dark,3)+
    p('M22 35H82L89 98Q90 107 81 107H22Q13 107 14 98Z','cherry',edge,3)+
    icing('M25 36H95',7)+
    l('M35 46V29C35 4 72 3 72 29V46',edge,10)+l('M35 46V29C35 4 72 3 72 29V46','gold',6)+
    dot(35,46,5,'gold',edge,2)+dot(72,46,5,'gold',edge,2)+
    pine(52,94,.83)+holly(83,37,.76,21)+shine('M26 56L22 88',3))+
    twinkle(21,16,7),
  pizza: at(66,61,1,-13,
    p('M-42 -31Q-8 -57 42 -31L4 47Q0 53 -4 47Z','gold',brown,3.5)+
    l('M-41 -31Q-5 -55 42 -31',edge,23)+l('M-41 -31Q-5 -55 42 -31','honey',18)+
    icing('M-40 -34Q-5 -59 41 -34',7)+
    dot(-17,-14,11,'cherry',brown,1.8)+dot(14,-8,9,'cherry',brown,1.8)+
    dot(-4,12,9,'cherry',brown,1.8)+dot(-2,-24,4,'fir')+dot(2,27,3,'fir')+
    dot(-21,-18,2.7,cream)+dot(11,-11,2.5,cream)+dot(-7,9,2,cream)+
    l('M22 2V21M-18 6V14','#ffd455',6)+holly(24,-32,.72,21))+
    twinkle(31,81,9)+twinkle(104,69,7),

  ice:
    p('M30 52L55 106Q60 116 65 106L90 52Z','honey',edge,3)+
    l('M38 65L71 84M48 85L65 95M81 65L49 84M72 85L55 95','#ffe6a3',3)+
    p('M24 48C4 25 53 25 52 9C86 9 101 26 88 45C111 50 97 74 82 67Q71 61 69 73C67 83 55 81 53 69Q49 63 42 67C24 74 6 61 24 48Z','snow',brown,2.8)+
    l('M29 46Q52 51 84 37M45 31Q57 31 66 25','#f37a73',5)+
    holly(59,25,.9,8)+dot(35,56,3,'gold')+dot(57,58,3,'cherry')+dot(80,52,4,'fir')+
    twinkle(19,20,7)+twinkle(91,86,8),

  apple:
    p('M60 38C24 12 -1 55 19 90Q34 116 60 103C85 117 103 96 106 71C112 43 89 16 60 38Z','cherry',edge,3)+
    shine('M25 60Q26 46 38 44',5)+dot(26,70,3,cream)+
    l('M60 40Q54 20 69 10',edge,8)+l('M59 35Q57 22 68 13','#f8ad65',3)+
    p('M60 35Q62 10 95 13Q89 38 60 35Z','fir',dark)+
    l('M65 32L82 21','#b0eea2',2.5)+
    icing('M17 49Q27 23 49 34',10)+flake(75,71,19)+
    bow(51,29,.62,-15,'gold')+twinkle(102,28,7),

  boba: at(60,59,1,8,
    rect(9,-53,12,36,4,'fir',dark,2)+
    p('M-37 -18H37L30 41Q30 50 20 50H-20Q-30 50 -30 41Z','gold',edge,3)+
    p('M-34 -9Q-22 -4 0 -9T34 -9L31 19H-31Z','cherry')+
    [-20,-7,6,19].map((x,i)=>dot(x,i%2?36:30,5.5,'cocoa',edge,1.4)).join('')+
    dot(10,24,4.5,'cocoa')+flake(1,4,12)+
    p('M-36 -20Q-32 -46 0 -46Q32 -46 36 -20Z','snow',brown)+
    rect(-42,-24,84,13,5,'fir',dark)+
    shine('M-28 -3L-25 21',3)+holly(-12,-31,.8,-16))+
    twinkle(107,19,7)+twinkle(11,78,7),

  // Transit
  bike:
    [28,92].map(x=>dot(x,79,22,'ice',dark,3)+dot(x,79,16,'night',cream,2)+
      l(`M${x} 66v26m-13 -13h26`,'#96c9c8',2)).join('')+
    l('M28 79L47 48H79L58 79H28M58 79L40 34M92 79L74 26H88',edge,9)+
    l('M28 79L47 48H79L58 79H28M58 79L40 34M92 79L74 26H88','#ff6451',6)+
    l('M29 35H48M79 26H90',cream,8)+dot(57,79,9,'gold',brown,2)+
    dot(28,79,5,'gold')+dot(92,79,5,'gold')+
    rect(82,35,28,18,5,'honey',edge,2)+holly(96,37,.63,16)+twinkle(22,18,9),

  car:
    rect(12,70,21,31,8,'night',dark)+rect(87,70,21,31,8,'night',dark)+
    p('M20 54L26 36Q29 27 37 27H84Q92 27 95 36L100 54Q112 58 112 74V84Q112 91 103 91H17Q8 91 8 84V74Q8 58 20 54Z','cherry',edge,3)+
    p('M28 53L33 38Q34 35 40 35H81Q85 35 87 38L92 53Z','lens',dark)+
    l('M46 39L38 49M57 39L49 49','#b2eced',3)+
    icing('M29 30Q41 25 60 27T91 30',7)+
    rect(38,13,30,15,3,'fir',dark,2)+l('M53 14V27','#ffcd55',5)+bow(53,13,.47,0,'gold')+
    rect(68,16,18,13,3,'gold',brown,2)+l('M77 16V27','#ed3c36',4)+bow(77,16,.32)+
    dot(26,69,10,'gold',edge)+dot(94,69,10,'gold',edge)+
    rect(43,66,34,13,6,'night',edge,2)+l('M16 87H104','#c7e7e3',6)+
    holly(60,68,.64)+twinkle(108,33,7),

  plane: at(67,61,1,-36,
    p('M-48 -1L-58 -23Q-59 -27 -51 -27L-31 -11 -5 -11 -22 -47Q-23 -52 -13 -51L25 -11H38C58 -11 66 4 44 8L-24 11Q-42 11 -48 -1Z','snow',dark,3)+
    p('M-56 -24L-48 -2 -29 -10 -49 -26Z','cherry')+
    p('M-22 -48L-14 -32 1 -36 -14 -50Z','cherry')+
    l('M-35 5H35','#18aa83',4)+
    p('M-5 3L-26 40Q-27 47 -17 46L26 3Z','cherry',edge,2.6)+
    l('M-15 28L-6 35','#ffc54f',5)+
    [-22,-10,2,14].map(x=>dot(x,-4,3.8,'lens',dark,1.5)).join('')+
    l('M35 -7L40 -3H50',dark,4)+star(-45,-14,6))+
    twinkle(24,21,9)+twinkle(97,88,9)+twinkle(83,97,4),

  // Everyday
  shirt:
    p('M39 18L16 30 5 63 25 72 33 56 29 103Q60 110 91 103L87 56 95 72 115 63 104 30 81 18Z','cherry',edge,3)+
    l('M39 19Q60 40 81 19',edge,14)+l('M39 19Q60 40 81 19','fir',10)+
    l('M10 61L25 67M110 61L95 67M34 99Q60 103 86 99',cream,8)+
    l('M31 42L41 49 51 42 61 49 71 42 81 49 89 42M34 84H86',cream,4)+
    flake(60,66,14)+dot(39,66,3,'gold')+dot(81,66,3,'gold')+holly(80,23,.69,25),

  phone: at(60,61,1,11,
    rect(-34,-51,68,102,13,'cherry',edge,3)+
    rect(-28,-45,56,83,8,'lens',dark,3)+rect(-13,-46,26,8,4,'night')+
    p('M-26 20Q-8 14 0 23Q13 17 26 20V34H-26Z','snow')+
    pine(0,22,1)+
    l('M-7 44H7',cream,4)+dot(-19,-24,2.7,cream)+dot(15,-16,2,white))+
    holly(37,25,.8,-27)+twinkle(100,83,9),

  bed:
    rect(8,23,77,66,10,'honey',edge,3)+rect(16,31,61,33,7,'fir',edge,2)+
    rect(13,77,13,30,4,'cocoa',edge,2)+rect(94,77,13,30,4,'cocoa',edge,2)+
    rect(9,47,44,25,11,'snow',brown,2)+rect(48,47,39,24,10,'snow',brown,2)+
    p('M10 81L26 56Q30 52 36 52H87L110 73V88H10Z','cherry',edge,3)+
    flake(60,69,13)+
    l('M14 81H105',cream,8)+rect(6,83,108,13,5,'honey',edge,3)+
    dot(17,89,3,'gold')+dot(103,89,3,'gold')+
    holly(32,31,.78,-12)+star(98,35,11,17)+twinkle(75,12,6),

  game:
    p('M16 48Q22 26 47 34H73Q98 26 104 48L113 84C116 105 98 112 86 97L74 81H46L34 97C22 112 4 105 7 84Z','cherry',edge,3)+
    l('M18 63L23 48Q28 40 38 40',cream,3)+
    dot(35,59,18,'snow',edge,2)+l('M25 59H45M35 49V69',dark,7)+
    dot(84,48,6,'gold',edge,2)+dot(95,59,6,'fir',dark,2)+
    dot(73,59,6,'ice',dark,2)+dot(84,70,6,'snow',edge,2)+
    star(60,68,9)+hat(54,32,.76,-9)+twinkle(15,26,8),

  film: at(60,66,1,-9,
    rect(-45,-24,90,67,9,'fir',dark,3)+
    rect(-46,-21,92,17,3,'cherry',edge)+
    g('rotate(-14 -44 -23)',rect(-46,-34,93,15,4,'cherry',edge)+
      [-32,-8,16,37].map(x=>l(`M${x} -32l-7 11`,cream,7)).join(''))+
    [-37,-15,7,29].map(x=>l(`M${x} -18l7 11`,cream,7)).join('')+
    p('M-10 5L16 20 -10 34Z','gold',edge,2.4)+
    l('M-34 8V30M34 8V30',cream,3))+
    holly(29,42,.83,24)+twinkle(22,15,7),
  kit: at(59,61,1,7,
    rect(-21,-47,42,33,10,'gold',edge,3)+rect(-12,-40,24,20,4,'night',edge)+
    rect(-48,-29,96,71,13,'cherry',edge,3)+
    l('M-34 -27V39M34 -27V39','#ffcc63',5)+
    rect(-24,-18,48,48,15,'snow',brown,2.5)+
    l('M-11 6H11M0 -5V17','#d92738',11)+
    shine('M-42 -12V12',3)+holly(31,-26,.75,13))+
    twinkle(20,17,8),

  gift: g('rotate(-6 60 60)',
    rect(20,48,80,57,9,'cherry',edge,3)+rect(50,48,20,57,2,'gold',brown,2)+
    flake(35,79,10)+flake(84,79,10)+
    rect(14,33,92,23,7,'fir',dark,3)+rect(50,33,20,23,2,'gold',brown,2)+
    icing('M20 36H101',6)+bow(60,34,1.19,0,'gold')+shine('M27 64V69M27 89V94'))+
    twinkle(16,19,7)+twinkle(106,82,7),

  paw: g('rotate(-9 60 60)',
    [[21,53,-20],[44,33,-8],[77,33,8],[99,53,20]].map(([x,y,a])=>
      at(x,y,1,a,oval(0,0,12,16,'honey',edge)+oval(0,0,8,11,'pink',brown,1.5)+dot(-3,-6,2,cream))).join('')+
    p('M30 76C39 69 39 53 60 53C81 53 81 69 90 76C111 98 88 111 72 104Q60 99 48 104C32 111 9 98 30 76Z','honey',edge,3)+
    p('M60 94Q35 80 45 71Q51 66 60 74Q69 66 75 71Q85 80 60 94Z','cherry',edge,2.4)+
    hat(44,26,.54,-10)+holly(83,93,.67,20)),

  cap:
    p('M26 49H94V82Q60 101 26 82Z','fir',dark,3)+
    p('M26 74Q60 90 94 74V83Q60 101 26 83Z','gold',brown,2)+
    p('M5 41L60 17 115 41 60 68Z','cherry',edge,3)+
    icing('M9 41L60 18 111 41',6)+
    l('M59 40L101 53V82',brown,7)+l('M59 40L101 53V82','#ffdd70',4)+
    star(59,40,12)+p('M94 95L99 74H104L110 95Q102 99 94 95Z','gold',edge,2)+
    dot(101,74,7,'gold',edge,2)+holly(33,69,.74,-14)+twinkle(17,21,7),

  laptop:
    rect(15,21,90,68,8,'cherry',edge,3)+rect(22,29,76,50,4,'lens',dark,2)+
    p('M23 69Q51 58 65 69Q79 60 97 65V78H23Z','snow')+
    pine(60,68,.81)+dot(38,44,2,cream)+dot(79,59,2,cream)+dot(32,58,2,cream)+
    icing('M22 23H92',7)+
    p('M15 85H105L114 95Q112 103 102 103H18Q7 103 6 95Z','snow',dark,3)+
    rect(45,87,30,7,3,'night')+holly(91,26,.71,17)+twinkle(10,14,6),

  wallet: at(60,63,1,-8,
    rect(-48,-31,91,70,10,'cocoa',edge,3)+
    at(-8,-21,1,-11,rect(-30,-24,60,40,5,'fir',dark)+
      rect(-23,-19,46,30,4,none,'#a6e69c',2))+
    coin(18,-25,1.02,11)+
    rect(-48,-15,92,57,9,'cherry',edge,3)+
    '<path d="M35 -9H-35Q-42 -9 -42 -2V30Q-42 36 -35 36H35" fill="none" stroke="#ffc785" stroke-width="2.5" stroke-dasharray="4 5"/>'+
    rect(13,0,39,24,11,'honey',edge,3)+dot(27,12,7,'gold',edge,2)+
    flake(-14,13,15)+holly(-26,-14,.68,6))+
    twinkle(10,31,7),

  coins:
    [88,76,64,52].map(y=>at(42,y,1,0,
      rect(-32,-6,64,17,5,'gold',brown,2)+oval(0,9,31,7,'amber',brown,2)+
      rect(-30,-3,60,12,1,'gold')+l('M-21 4V9M-14 5V10M12 5V10','#ffe895',3)+
      oval(0,-5,32,9,'gold',brown,2))).join('')+
    coin(68,42,1.35,11)+coin(86,79,1.19,-9)+holly(44,93,.82,-8)+
    twinkle(19,22,9)+twinkle(106,35,6),

  camera: at(60,63,1,7,
    rect(-27,-42,54,37,9,'night',dark)+rect(-38,-41,16,20,4,'gold',edge,2)+
    rect(-50,-31,100,70,12,'cherry',edge,3)+
    rect(-48,-29,96,19,8,'snow',brown,2)+
    rect(-41,-4,16,35,6,'fir',dark,2)+
    dot(7,4,29,'gold',edge)+dot(7,4,23,'night',dark)+dot(7,4,17,'lens',cream,1.7)+
    dot(1,-2,6,white)+dot(14,12,2.7,'ice')+
    dot(38,-19,5,'cherry',edge,2)+icing('M-21 -40H20',7)+holly(-32,-22,.78,-10))+
    twinkle(99,19,8),
};

async function render() {
  const keys = Object.keys(require('../src/theme/art.json').icons[0]);
  assert.deepEqual(Object.keys(icons).sort(),keys.slice().sort());
  const entries = {};
  const preview = [];
  for (const [i,key] of keys.entries()) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 120 120"
      stroke-linecap="round" stroke-linejoin="round"><defs>${defs}</defs>${icons[key]}</svg>`;
    const webp = await sharp(Buffer.from(svg)).resize(120,120).webp({ quality: 91, effort: 6, smartSubsample:true }).toBuffer();
    const {data,info} = await sharp(webp).extractChannel('alpha').raw().toBuffer({resolveWithObject:true});
    assert.ok(data.some(a=>a===255), key + ' is empty');
    const edges = data.some((a,j)=> a>15 && (j<info.width || j>=data.length-info.width ||
      j%info.width===0 || j%info.width===info.width-1));
    assert.ok(!edges, key + ' touches image bounds');
    entries[key] = 'data:image/webp;base64,' + webp.toString('base64');
    if (process.argv[2]) {
      const left = (i % 6)*164;
      const top = Math.floor(i / 6)*150;
      preview.push({ input:webp, left, top:top+15 });
      preview.push({ input:await sharp(webp).resize(32,32).png().toBuffer(), left:left+120, top:top+60 });
    }
  }
  assert.equal(new Set(Object.values(entries)).size, keys.length);
  writeFileSync(join(__dirname,'../src/theme/christmasIcons.json'),JSON.stringify(entries,null,2)+'\n');
  if (preview.length) {
    await sharp({create:{width:984,height:750,channels:3,background:'#092925'}})
      .composite(preview).png().toFile(process.argv[2]);
  }
}

render().catch(error => {console.error(error); process.exitCode=1;});

