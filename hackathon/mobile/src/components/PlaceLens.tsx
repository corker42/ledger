import { t } from '../i18n';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, AppState, Keyboard, Linking, Pressable, Text, TextInput, View } from 'react-native';
import { useApp } from '../store/AppContext';
import { findPlaces, markerUri, placeTerm, searchUri, topics, type PlaceHit, type Topic } from '../utils/amap';
import { Button, Chip, Icon, Sheet } from './ui';

const topicLabel = (topic:Topic) => t(topic, {
  餐饮:'Food', 地铁站:'Metro', 便利店:'Convenience store', 咖啡:'Coffee',
}[topic]);

export default function PlaceLens({ place }: { place: string }) {
  const { palette: p, ledgerId } = useApp();
  const [opened, setOpened] = useState<string | null>(null);
  const close = React.useCallback(() => setOpened(null), []);
  const term = placeTerm(place);
  const identity = ledgerId + '/' + place;
  useEffect(() => { setOpened(null); }, [identity]);
  if (!term) return null;
  return <>
    <Pressable accessibilityRole="button" onPress={() => setOpened(identity)}
      style={({ pressed }) => ({ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center',
        gap: 7, minHeight: 40, opacity: pressed ? 0.65 : 1 })}>
      <Icon name="navigate-circle-outline" size={19} color={p.primary} />
      <Text style={{ color: p.primary, fontSize: 14, fontWeight: '600' }}>{t('打开地图 · Google / 高德','Open maps · Google / Amap')}</Text>
      <Icon name="chevron-forward" size={14} color={p.primary} />
    </Pressable>
    {opened === identity && <SearchPanel term={term} close={close} />}
  </>;
}

function SearchPanel({ term, close }: { term: string; close: () => void }) {
  const { palette: p } = useApp();
  const [word, setWord] = useState(term);
  const [topic, setTopic] = useState<Topic>('餐饮');
  const [advanced, setAdvanced] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [anchor, setAnchor] = useState<PlaceHit | null>(null);
  const [hits, setHits] = useState<PlaceHit[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef<AbortController | null>(null);
  const usable = placeTerm(word);
  const hint = { color: p.textSecondary, fontSize: 13, lineHeight: 20 };
  const field = { color: p.text, backgroundColor: p.cardAlt, borderRadius: 12,
    borderWidth: 1, borderColor: p.border, paddingHorizontal: 13, fontSize: 15, minHeight: 45 };

  // 面板关闭即卸载组件。进入后台时也释放输入框中的 Key，终止仍在进行的请求。
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background') close();
    });
    return () => {
      subscription.remove();
      running.current?.abort();
    };
  }, [close]);

  function clearResults() {
    running.current?.abort();
    running.current = null;
    setBusy(false);
    setHits(null);
    setError('');
  }

  function openGoogle() {
    if (!usable) return;
    Keyboard.dismiss();
    const query=usable;
    Alert.alert(t('打开 Google 地图？','Open Google Maps?'),
      query+'\n\n'+t('Google 会收到以上地名和 IP 地址等网络信息。链接不包含金额、账单或设备定位。',
        'Google receives the search above and network information such as your IP. The link has no amounts, entries or device location.'), [
        {text:t('取消','Cancel'),style:'cancel'},
        {text:t('继续','Continue'),onPress:async()=>{
          try {
            await Linking.openURL('https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(query));
          } catch {
            Alert.alert(t('打开失败','Could not open the map'),t('请确认已安装浏览器。','Check that a browser is installed.'));
          }
        }},
      ]);
  }

  function openMap(hit?: PlaceHit) {
    Keyboard.dismiss();
    const message = hit ? t('将所选地点「' + hit.name + '」的名称和地图坐标交给高德。',
      'Amap receives the name and map coordinates of '+hit.name+'. ')
      : t('将「' + usable + ' 附近 ' + topic + '」交给高德搜索。','Amap receives the query “'+usable+' 附近 '+topic+'”. ');
    Alert.alert(t('打开高德地图？','Open Amap?'), message + t('会跳转到外部应用或浏览器。','This opens an external app or browser.'), [
      { text: t('取消','Cancel'), style: 'cancel' },
      { text: t('打开','Open'), onPress: async () => {
        try {
          await Linking.openURL(hit ? markerUri(hit) : searchUri(usable, topic));
        } catch {
          Alert.alert(t('打开失败','Could not open Amap'),t('请确认手机已安装浏览器或高德地图。','Check that a browser or Amap is installed.'));
        }
      } },
    ]);
  }

  async function search() {
    if (running.current) return;
    Keyboard.dismiss();
    const controller = new AbortController();
    running.current = controller;
    setBusy(true);
    setError('');
    setHits(null);
    try {
      const list = await findPlaces(apiKey, anchor ? { center: anchor.location, topic } : { place: word }, controller.signal);
      if (!controller.signal.aborted) setHits(list);
    } catch (e) {
      if (!controller.signal.aborted) setError(t(e instanceof Error ? e.message : '高德查询失败，请稍后重试。','Amap search failed. Check your key and try again.'));
    } finally {
      if (running.current === controller) {
        running.current = null;
        setBusy(false);
      }
    }
  }

  return <Sheet title={t("地点搜索","Place search")} visible onClose={close} closeLabel={t('关闭','Close')}>
    <View style={{ padding: 18, gap: 13 }}>
      {anchor ? <Pressable accessibilityRole="button" onPress={() => { clearResults(); setAnchor(null); }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
        <Icon name="pin-outline" color={p.primary} />
        <Text numberOfLines={2} style={{ flex: 1, fontSize: 17, fontWeight: '600', color: p.text }}>{anchor.name}</Text>
        <Text style={{ color: p.primary }}>{t('重选地点','Change place')}</Text>
      </Pressable> : <>
        <Text style={hint}>{t('先核对地名，可改成附近的地标。搜索不会改动原账单。','Check the place name or enter a nearby landmark. Searches do not change your ledger.')}</Text>
        <TextInput accessibilityLabel={t('搜索地名','Place name')} value={word} maxLength={70} style={field}
          placeholder={t('城市与路名、商场或车站','City, street or landmark')} placeholderTextColor={p.textTertiary}
          onChangeText={text => { clearResults(); setWord(text); }} />
        {!usable && <Text style={{ color: p.warning }}>{t('请输入简短的地名，请勿填写坐标、电话等个人信息。','Enter a short place name without private details, coordinates or phone numbers.')}</Text>}
        {!advanced && <Button title={t('Google 地图 · 仅搜索地名','Google Maps · Place only')}
          disabled={!usable} icon="open-outline" onPress={openGoogle}/>}
      </>}
      <View style={{ flexDirection: 'row', gap: 7, flexWrap: 'wrap' }}>
        {topics.map(t => <Chip key={t} label={topicLabel(t)} active={t === topic}
          onPress={() => { if (anchor && t !== topic) clearResults(); setTopic(t); }} />)}
      </View>
      {!advanced ? <>
        <Text style={hint}>{t('确认后只用地名与类别在高德搜索。不会附带账单、金额或手机定位。','Amap receives the place and category after confirmation. No entries, amounts or device location are included.')}</Text>
        <Button title={t('打开高德地图','Open Amap')} icon="open-outline" disabled={!usable} onPress={() => openMap()} />
        <Button title={t('在台账内查周边 · 需 Key','Find nearby in app · Amap key required')} variant="ghost" onPress={() => setAdvanced(true)} />
      </> : <>
        <Text style={hint}>{anchor ? t('高德将按所选地标的地图坐标和类别查找 1 公里内的地点。距离按直线估算。','Amap uses landmark coordinates and category for a 1 km search. Distances are approximate.')
          : t('点击匹配后将地名与 Key 发往高德。选定地标后可查 1 公里内的地点。Key 仅在本面板暂存。','Find landmark sends this place and your key to Amap. Pick a landmark for a 1 km search. The key is kept only while this panel is open.')}</Text>
        {!anchor && <TextInput accessibilityLabel={t('高德 Web 服务 Key','Amap Web Service key')} secureTextEntry
          autoCapitalize="none" autoCorrect={false} autoComplete="off" importantForAutofill="no"
          placeholder={t('高德 Web 服务 Key','Amap Web Service key')} placeholderTextColor={p.textTertiary} style={field}
          value={apiKey} onChangeText={text => { clearResults(); setApiKey(text); }} />}
        <Button title={anchor ? t('查询周边' + topic, 'Find nearby · '+topicLabel(topic)) : t('匹配地标','Find landmark')} loading={busy} disabled={!usable || !apiKey.trim()} onPress={search} />
        {!!error && <Text accessibilityLiveRegion="polite" style={{ color: p.warning }}>{error}</Text>}
        {hits && <Text style={hint}>{!hits.length ? t('未找到匹配地点，请换个地名或类别。','No results. Try another place or category.') : anchor
          ? t('高德地图提供 · 点地点打开地图','Amap · Tap a result to open it') : t('高德地图提供 · 选一个地点作为搜索中心','Amap · Choose a search center')}</Text>}
        {hits?.map((hit, index) => <Pressable accessibilityRole="button" key={index}
          onPress={() => { if (anchor) openMap(hit); else { clearResults(); setAnchor(hit); } }}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 46, opacity: pressed ? 0.6 : 1 })}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontWeight: '600', fontSize: 15, color: p.text }}>{hit.name}</Text>
            {!!hit.address && <Text style={hint}>{hit.address}</Text>}
          </View>
          {hit.meters !== undefined && <Text style={{ color: p.primary }}>{t('约 '+hit.meters+' 米','~'+hit.meters+' m')}</Text>}
          <Icon name={anchor ? 'open-outline' : 'chevron-forward'} color={p.primary} size={17} />
        </Pressable>)}
        <Button title={t('清空 Key，返回地图搜索','Clear key and return to maps')} variant="ghost" onPress={() => {
          clearResults(); setApiKey(''); setAnchor(null); setAdvanced(false);
        }} />
      </>}
    </View>
  </Sheet>;
}
