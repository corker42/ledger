import type { PetId } from './behavior';

type Eye = [x: number, y: number, angle: number];
export type Limb = {
  path: string;
  origin: [number, number];
  turn: number;
  lift: number;
  reach: number;
};
export type Rig = {
  side: number;
  head: string;
  body: string;
  detail: string;
  pivot: [x: number, y: number];
  joint: 'neck' | 'tail';
  eyes: [Eye, Eye];
  fur: [top: string, bottom: string];
  swing: number;
  tilt: number;
  tempo: number;
  lag: number;
  lead: Limb;
  follow: Limb;
  // The small patch of fur revealed when a paw lifts.
  lining?: [path: string, shade: string, light: string, fadeFrom?: number];
  starlight?: [core: string, glow: string, halo: string];
};

// Paths share the original WebP's coordinates. The overlaps sit under the jaw and ear roots.
export const rigs: Record<PetId, Rig> = {
  vinyl: {
    side: 392,
    head: 'M0 0H392V241H374Q354 294 187 287Q77 286 50 240L0 237Z',
    body: 'M87 245Q188 289 313 256Q376 339 298 355Q220 363 111 356Q42 336 87 245Z',
    lining: ['M106 345Q116 280 210 302Q298 272 311 349Q208 374 106 345Z', '#652514', '#41190e'],
    lead: { path: 'M104 349Q105 312 148 297Q201 277 213 325V392H102Z',
      origin: [157, 304], turn: 13, lift: 21, reach: -6 },
    follow: { path: 'M213 325Q226 279 266 295Q309 307 312 350V392H213Z',
      origin: [264, 304], turn: -11, lift: 20, reach: 5 },
    detail: 'M0 219Q56 216 102 278Q80 308 112 362Q13 340 0 292Z',
    joint: 'tail', pivot: [86, 318],
    eyes: [[157, 176, -15], [276, 176, 13]], fur: ['#ba4c2e', '#fedfc5'],
    swing: 15, tilt: -5, tempo: 1, lag: 295,
  },
  moon: {
    side: 392,
    head: 'M0 0H275Q312 98 323 204Q336 272 196 266L105 261Q79 351 0 360Z',
    body: 'M113 215H283Q331 322 289 335Q212 344 105 335Q58 327 113 215Z',
    lining: ['M107 331Q117 290 177 299L220 303Q287 284 291 332Q204 350 107 331Z', '#c29c8e', '#a98589'],
    lead: { path: 'M101 342Q109 285 160 290Q195 292 200 334V363H101Z',
      origin: [154, 300], turn: 16, lift: 22, reach: -2 },
    follow: { path: 'M200 334Q208 287 251 291Q284 294 295 339V363H200Z',
      origin: [248, 300], turn: -16, lift: 22, reach: 2 },
    detail: 'M255 0H392V357Q326 348 297 237Q300 129 255 0Z',
    joint: 'neck', pivot: [299, 141],
    eyes: [[136, 170, -14], [264, 170, 15]], fur: ['#bd98ad', '#f8d7ca'],
    swing: -7.5, tilt: 4, tempo: 1.21, lag: 110,
  },
  arcade: {
    side: 392,
    head: 'M0 0H140Q155 66 221 59Q281 51 322 83L392 0V230Q320 267 117 249L0 219Z',
    body: 'M69 201H329Q408 349 268 392H148Q6 371 69 201Z',
    lead: { path: 'M0 194Q56 209 90 262Q82 307 45 364H0Z',
      origin: [73, 241], turn: 21, lift: 4, reach: 1 },
    follow: { path: 'M392 195Q343 201 330 250Q337 323 354 355H392Z',
      origin: [343, 239], turn: -21, lift: 4, reach: -1 },
    detail: 'M118 0H333V94Q278 56 222 89Q177 91 144 57Z',
    joint: 'neck', pivot: [208, 64],
    eyes: [[139, 168, -14], [279, 168, 15]], fur: ['#bcc589', '#f6e5bf'],
    swing: 18, tilt: 5, tempo: 0.76, lag: 18,
  },
  butter: {
    side: 392,
    head: 'M0 0H229Q291 45 326 103L392 139V228Q340 288 43 266L0 238Z',
    body: 'M49 235H317Q373 343 276 361Q217 366 174 362L177 392H0V269Z',
    lining: ['M197 359Q245 308 275 356Q244 369 197 362Z', '#bd733e', '#a85d2a'],
    lead: { path: 'M197 361Q201 339 225 331Q254 313 278 347L288 392H191Z',
      origin: [240, 331], turn: -13, lift: 16, reach: 10 },
    follow: { path: 'M301 266L349 234H392V344L343 324Q311 308 301 266Z',
      origin: [313, 275], turn: -25, lift: 1, reach: 0 },
    detail: 'M220 0H392V131L308 117Q263 41 220 32Z',
    joint: 'neck', pivot: [285, 94],
    eyes: [[125, 154, -17], [258, 154, 18]], fur: ['#de8e50', '#ffe1ce'],
    swing: 8, tilt: -4, tempo: 0.9, lag: 95,
  },
  christmas: {
    side: 512,
    head: 'M129 0H512V245L364 255Q333 312 106 263L0 237V175H87Q105 125 170 90Z',
    body: 'M90 236H350L361 309L305 341Q347 401 344 454L353 512H0V487L78 441Q116 386 113 329H82Z',
    lining: ['M103 387Q110 345 128 340L287 351Q325 387 271 424L261 447H112L98 405Z', '#8c4318', '#f5c58e', 0.73],
    starlight: ['#fffef1', '#fff3a2', '#ffce4a'],
    lead: { path: 'M73 370Q90 319 129 338L157 337Q191 276 213 340Q233 343 241 355Q299 337 305 378Q307 409 229 423L181 411Q144 428 127 408Q80 423 73 370Z',
      origin: [207, 363], turn: -4, lift: 36, reach: 2 },
    follow: { path: 'M346 306Q338 344 294 349Q334 412 344 468L375 479L484 410V318Z',
      origin: [314, 342], turn: -17, lift: 1, reach: 0 },
    detail: 'M0 0H135L185 80Q160 122 116 179H0Z',
    joint: 'neck', pivot: [143, 130],
    eyes: [[144, 192, 17], [266, 221, 12]], fur: ['#f4d1ac', '#ffe0c9'],
    swing: -14, tilt: -7, tempo: 1.08, lag: 120,
  },
};
