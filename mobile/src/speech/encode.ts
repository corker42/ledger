import type {Language} from '../i18n';
import words from './lexicon.json';

// mili-tts v0.3 shared trunk, symbol index in the upper bits and tone/stress in the low four.
const BOS = 16, EOS = 32, WORD = 80, COMMA = 112, END = 128;
const dictionary:Record<string,number[]> = words;
const phrases = Object.keys(words).filter(w => /^[\u4e00-\u9fff]/.test(w)).sort((a,b) => b.length-a.length);
const numeric = /^[零一二三四五六七八九十百千万亿月元角分负]$|^(美元|美分|欧元|欧分|英镑|便士)$/;

// The vocabulary is deliberately closed. An unknown phrase must not silently lose its amount.
function split(line:string, lang:Language):string[] {
  if (lang==='en') return line.toLowerCase().replace(/[,.]/g, ' $& ').trim().split(/\s+/);
  const parts:string[]=[];
  for (let i=0; i<line.length;) {
    const term = /[，。]/.test(line[i]) ? line[i] : phrases.find(w=>line.startsWith(w,i));
    if (!term) throw Error('Unknown narration term');
    parts.push(term);
    i+=term.length;
  }
  return parts;
}

function amountPhones(terms:string[]) {
  const result:number[]=[];
  for (const [i,term] of terms.entries()) {
    const current=dictionary[term];
    let last=current[current.length-1] & 15;
    if (term==='一' && /^(十|百|千|万|亿|元|角|分|美元|欧元|英镑|美分|欧分|便士)$/.test(terms[i+1])) {
      const next=dictionary[terms[i+1]].find(x=>(x&15)>0);
      last = next && (next&15)===4 ? 2 : 4;
    }
    if (result.length && (result[result.length-1]&15)===3 && (current.find(n=>(n&15)>0)!&15)===3) {
      result[result.length-1] -= 1; // 五角、九百 and other consecutive third tones
    }
    result.push(...current.slice(0,-1), (current[current.length-1]&~15)|last);
  }
  return result;
}

export function encodeSpeech(line:string, lang:Language):number[] {
  const terms=split(line,lang);
  const codes=[BOS];
  for (let i=0;i<terms.length;i++) {
    const term=terms[i];
    if (term==='，'||term===',') { codes.push(COMMA); continue; }
    if (term==='。'||term==='.') { codes.push(END); continue; }
    if (!Object.prototype.hasOwnProperty.call(dictionary,term)) throw Error('Unsupported narration');
    if (codes.length>1 && codes[codes.length-1]!==COMMA && term!=='是') codes.push(WORD);
    if (numeric.test(term)) {
      const start=i;
      while (i+1<terms.length && numeric.test(terms[i+1])) i++;
      codes.push(...amountPhones(terms.slice(start,i+1)));
    } else codes.push(...dictionary[term]);
  }
  codes.push(EOS);
  if (codes.length<4 || codes.length>256) throw RangeError('Invalid utterance length');
  return codes;
}
