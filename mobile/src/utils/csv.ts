// CSV 解析与生成。解析器正确处理引号、引号内换行与转义双引号。

export type CsvRow = string[];

export interface ParsedCsv {
  headers: string[];
  rows: CsvRow[];
}

/**
 * 自动探测分隔符（, ; \t）。
 * 只看「第一个非空行」（通常是表头）而不是前 5 行投票：
 * 数据行里若含较多 Tab（如备注里有制表符），投票会被数据带偏，
 * 把逗号分隔的文件误判成 Tab 分隔。
 * 表头行的分隔符才是真正决定列结构的那个。
 */
function detectDelimiter(text: string): string {
  const firstLine =
    text
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .find((l) => l.trim() !== '') ?? '';
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  for (const ch of firstLine) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch in counts) counts[ch]++;
  }
  // 表头全无分隔符时退回全行投票，兼容无表头的裸数据
  if (counts[','] === 0 && counts[';'] === 0 && counts['\t'] === 0) {
    const all = text.split(/\r?\n/).slice(0, 5).join('\n');
    inQuotes = false;
    for (const ch of all) {
      if (ch === '"') inQuotes = !inQuotes;
      else if (!inQuotes && ch in counts) counts[ch]++;
    }
  }
  // 优先逗号：同票时逗号最常见，避免误判
  const order = [',', ';', '\t'];
  const best = order.reduce((a, b) => (counts[b] > counts[a] ? b : a), ',');
  return counts[best] > 0 ? best : ',';
}

/** 解析整段 CSV。返回所有行（含表头行），不做类型推断。 */
export function parseCsvRows(text: string): CsvRow[] {
  const delim = detectDelimiter(text);
  const rows: CsvRow[] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  // 去掉 BOM
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\r') {
      // 忽略，等 \n
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

function escapeCell(v: string | number | null | undefined): string {
  const s = v == null ? '' : String(v);
  // 必须包含 \t：解析器的分隔符可能是 Tab，若单元格里的 Tab 不加引号，
  // 往返时会被当成列分隔符，把一个字段劈成两个（属性测试抓到的真 bug）。
  if (/[",\r\n\t;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** 生成带 BOM 的 CSV（Excel 直接打开中文不乱码） */
export function toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const lines = [headers.map(escapeCell).join(',')];
  for (const r of rows) lines.push(r.map(escapeCell).join(','));
  return `\uFEFF${lines.join('\r\n')}`;
}
