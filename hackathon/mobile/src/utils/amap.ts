// 网络边界只接收地名，或高德返回的坐标和预设类别。不接收交易对象。
export const topics = ['餐饮', '地铁站', '便利店', '咖啡'] as const;
export type Topic = (typeof topics)[number];
export interface PlaceHit {
  name: string;
  address: string;
  location: string;
  meters?: number;
}
type Search = { place: string } | { center: string; topic: Topic };

export function placeTerm(place: string) {
  const q = place.trim().replace(/\s*·\s*/g, ' ').replace(/\s+/g, ' ');
  // 系统定位失败时，旧记录可能只保存了经纬度。不要把原坐标带进地名搜索。
  if (!q || q.length > 70 || /\d{1,3}\.\d{3,}|\d{10}|[a-z0-9]{30}|[|\u0000-\u001f\uD800-\uDFFF]/i.test(q)) return '';
  if (/^(未填地点|未填写地点|无地点|手机银行|线上|网购|线上消费|网络购物|.*\s?App)$/i.test(q)) return '';
  return q;
}

function validPoint(value: string) {
  if (!/^-?\d{1,3}(?:\.\d{1,6})?,-?\d{1,2}(?:\.\d{1,6})?$/.test(value)) return false;
  const [lng, lat] = value.split(',').map(Number);
  return Math.abs(lng) <= 180 && Math.abs(lat) <= 90;
}

// URI API 是外部高德页面，不带 Web 服务 Key，也不读取手机的位置。
export function searchUri(place: string, topic: Topic) {
  const term = placeTerm(place);
  if (!term || !topics.includes(topic)) throw new Error('请填写可搜索的地名');
  return 'https://uri.amap.com/search?keyword=' + encodeURIComponent(term + ' 附近 ' + topic)
    + '&view=map&src=taizhang&callnative=1';
}

export function markerUri(hit: PlaceHit) {
  if (!validPoint(hit.location)) throw new Error('地点坐标无效');
  return 'https://uri.amap.com/marker?position=' + hit.location + '&name=' + encodeURIComponent(hit.name)
    + '&src=taizhang&coordinate=gaode&callnative=1';
}

function metersBetween(a: string, b: string) {
  const [x, y, u, v] = (a + ',' + b).split(',').map(n => Number(n) * Math.PI / 180);
  const h = Math.sin((v - y) / 2) ** 2 + Math.cos(y) * Math.cos(v) * Math.sin((u - x) / 2) ** 2;
  return Math.round(12_742_000 * Math.asin(Math.sqrt(Math.min(h, 1))));
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

class SearchError extends Error {}

function parseHits(payload: unknown, center?: string): PlaceHit[] {
  const invalid = new SearchError('高德返回的地点数据不完整，请稍后重试。');
  if (!payload || typeof payload !== 'object') throw invalid;
  const { status, infocode, pois } = payload as Record<string, unknown>;
  if (status !== '1' || infocode !== '10000') {
    // 不回显响应正文、异常消息或查询 URL，避免带出 Key。
    const code = /^\d{5}$/.test(text(infocode)) ? '（' + infocode + '）' : '';
    throw new SearchError('高德查询失败' + code + '，请检查 Web 服务 Key、权限及配额。');
  }
  if (!Array.isArray(pois)) throw invalid;
  const hits: PlaceHit[] = [];
  for (const raw of pois.slice(0, 5)) {
    if (!raw || typeof raw !== 'object') continue;
    const name = text(raw.name);
    const location = text(raw.location);
    if (!name || !validPoint(location)) continue;
    const address = [raw.cityname, raw.adname, raw.address].map(text).filter(Boolean).join(' ');
    hits.push({ name, location, address, meters: center ? metersBetween(center, location) : undefined });
  }
  if (pois.length && !hits.length) throw invalid;
  return hits;
}

export async function findPlaces(key: string, query: Search, signal: AbortSignal): Promise<PlaceHit[]> {
  if (!/^[a-zA-Z0-9]{32}$/.test(key.trim())) throw new SearchError('请输入 32 位高德 Web 服务 Key。');
  let path: string;
  if ('place' in query) {
    const term = placeTerm(query.place);
    if (!term) throw new SearchError('请使用简短的地名，避免坐标或个人信息。');
    path = 'text?keywords=' + encodeURIComponent(term);
  } else {
    if (!validPoint(query.center) || !topics.includes(query.topic)) throw new SearchError('请重新选择地点和类别。');
    path = 'around?location=' + query.center + '&keywords=' + encodeURIComponent(query.topic)
      + '&radius=1000&sortrule=distance';
  }
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal.aborted) throw new SearchError('已取消查询。');
  signal.addEventListener('abort', cancel);
  const timer = setTimeout(cancel, 8500);
  try {
    const response = await fetch('https://restapi.amap.com/v5/place/' + path + '&page_size=5&key=' + key.trim(), {
      signal: controller.signal, credentials: 'omit', redirect: 'error', cache: 'no-store',
    });
    if (!response.ok) throw new SearchError('高德服务暂不可用，请稍后再试。');
    return parseHits(await response.json(), 'center' in query ? query.center : undefined);
  } catch (error) {
    if (signal.aborted) throw new SearchError('已取消查询。');
    if (controller.signal.aborted) throw new SearchError('查询超时，请检查网络后重试。');
    if (error instanceof SearchError) throw error;
    throw new SearchError('暂时无法获取高德地点，请检查网络后重试。');
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}
