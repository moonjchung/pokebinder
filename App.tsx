import React, { useEffect, useState } from 'react';
import { BackHandler, Keyboard, Pressable, StatusBar, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StoreProvider, useStore, type Route, type Tab } from './src/store';
import { C, Empty, Icon, T, type IconName } from './src/ui/kit';
import { BAR, Frost, LiveBlur, page, PageDepth, Stage, useBar } from './src/ui/glass';
import { AddSheet } from './src/ui/shared';
import { CheckSheet } from './src/ui/checks';
import { Loading } from './src/ui/Loading';
import { Inspect } from './src/ui/Inspect';
import { Home } from './src/screens/Home';
import { Scan } from './src/screens/Scan';
import { Browse, SetScreen } from './src/screens/Browse';
import { Binder } from './src/screens/Binder';
import { Trade } from './src/screens/Trade';
import { CardScreen, Wishlist } from './src/screens/Card';
import { ItemScreen } from './src/screens/Item';
import { Settings } from './src/screens/Settings';

// Android's launch picture stays until the loading page has drawn itself in the same place
void SplashScreen.preventAutoHideAsync().catch(() => {});

const TABS: [Tab, string, IconName, IconName][] = [['home', 'Home', 'home-outline', 'home'], ['browse', 'Browse', 'search-outline', 'search'], ['scan', 'Scan', 'scan-outline', 'scan'], ['binder', 'Binder', 'albums-outline', 'albums']];

function Page({ r }: { r: Route }) {
  switch (r.name) {
    case 'card': return <CardScreen lang={r.lang} id={r.id} />;
    case 'set': return <SetScreen lang={r.lang} id={r.id} />;
    case 'item': return <ItemScreen id={r.id} ids={r.ids} />;
    case 'wishlist': return <Wishlist />;
    case 'settings': return <Settings />;
    case 'trade': return <Trade />;
  }
}

function Shell() {
  const st = useStore();
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (st.stack.length) { st.pop(); return true; }
      if (st.tab !== 'home') { st.setTab('home'); return true; }
      return false;
    });
    return () => sub.remove();
  }, [st.stack.length, st.tab]);
  const covered = st.stack.length > 0; const bar = useBar(); const [typing, setTyping] = useState(false);
  useEffect(() => { const a = Keyboard.addListener('keyboardDidShow', () => setTyping(true)), b = Keyboard.addListener('keyboardDidHide', () => setTyping(false)); return () => { a.remove(); b.remove(); }; }, []);
  return (
    <LiveBlur.Provider value={st.settings.blur}><View importantForAccessibility={st.launching || st.inspecting ? 'no-hide-descendants' : 'auto'} style={{ flex: 1, backgroundColor: C.bg }}>
      <Stage top={st.stack.length} keep={st.stack.at(-1)?.name === 'card'}><SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right']}>
        {/* The tab stays mounted under a page so its scroll position and search survive. The camera does not. */}
        {covered && st.tab === 'scan' ? null : <View style={{ flex: 1, display: covered ? 'none' : 'flex' }}>{st.tab === 'home' ? <Home /> : st.tab === 'scan' ? <Scan /> : st.tab === 'browse' ? <Browse /> : <Binder />}</View>}
        {st.stack.map((r, i) => <View key={[i, r.name, 'lang' in r ? r.lang : '', 'id' in r ? r.id : ''].join(':')} style={{ flex: 1, display: i === st.stack.length - 1 ? 'flex' : 'none' }}><PageDepth value={i + 1}><Page r={r} /></PageDepth></View>)}
      </SafeAreaView></Stage>
      {st.toast ? <View pointerEvents="none" accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 16, right: 16, bottom: typing ? 16 : bar.room - 4, backgroundColor: C.text, borderRadius: 18, padding: 14 }}><Text style={{ color: C.bg, fontSize: 15, fontWeight: '600' }}>{st.toast}</Text></View> : null}
      {/* The tabs float over the page. They step aside for the keyboard. */}
      {typing ? null : <View style={{ position: 'absolute', left: 16, right: 16, bottom: bar.gap, height: BAR, flexDirection: 'row', padding: 5 }}><Frost key={String(covered)} still={covered} target={page} shape={{ borderRadius: BAR / 2 }} />
        {TABS.map(([k, label, off, on]) => { const sel = st.tab === k; return <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: sel }} accessibilityLabel={label} onPress={() => { if (k === 'binder' && !sel) st.setFilter('all'); st.setTab(k); }} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 1, borderRadius: 26, backgroundColor: sel ? 'rgba(185,164,255,0.24)' : undefined }}><Icon name={sel ? on : off} size={21} color={sel ? C.text : '#DAD8E8'} /><Text maxFontSizeMultiplier={1.2} style={{ color: sel ? C.text : '#DAD8E8', fontSize: 12, fontWeight: '600' }}>{label}</Text></Pressable>; })}
      </View>}
      <AddSheet />
      {st.launching ? null : <CheckSheet />}
    </View><Inspect /></LiveBlur.Provider>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      <StoreProvider cover={(p) => p.error && !p.ready ? <View onLayout={() => SplashScreen.hide()} style={{ flex: 1, backgroundColor: C.bg, justifyContent: 'center' }}><Empty title="Your binder couldn't open" body={`${p.error} Your cards are still saved on this phone.`} /></View> : <Loading ready={p.ready} leaving={p.leaving} progress={p.progress} onSkip={p.skip} />}><Shell /></StoreProvider>
    </SafeAreaProvider></GestureHandlerRootView>
  );
}
