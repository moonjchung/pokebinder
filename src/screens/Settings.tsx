import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { today } from '../db/binder';
import { builtOn } from '../db/catalog';
import { checkNewSets } from '../services/pricing';
import { pickText, shareText } from '../services/files';
import { buildBackup, buildCsv, planImport, readBackup, restoreBackup, runImport, type Backup, type ImportPlan } from '../services/transfer';
import { cleanKey, testKey } from '../services/justtcg';
import { useStore } from '../store';
import { Btn, C, Chip, Chips, Confirm, Dim, Field, H, Notice, Sheet, T, Top } from '../ui/kit';
import { CAN_BLUR, useBar } from '../ui/glass';
import { tucks } from '../ui/dock';
import { glass } from '../ui/theme';
import { ConditionChips, niceDate, openUrl } from '../ui/shared';

/** Optional. Without a key nothing else in the app changes. */
function JustKey() {
  const st = useStore(); const [v, setV] = useState(''); const [busy, setBusy] = useState<'save' | 'test' | null>(null); const [err, setErr] = useState<string | null>(null); const [ok, setOk] = useState<string | null>(null); const [drop, setDrop] = useState(false);
  const check = async (k: string) => { const l = await testKey(k); st.setJustLeft(l); return l ? `It works. ${l.day} lookups left today, ${l.month} this month.` : 'It works.'; };
  const save = async () => { const k = cleanKey(v); if (!k) return setErr('That doesn\'t look like a key. Copy the whole key and paste it here.'); setErr(null); setBusy('save'); try { const m = await check(k); await st.setJustKey(k); setV(''); setOk(m); } catch (e: any) { setErr(e?.message ?? 'The key could not be saved.'); } setBusy(null); };
  const test = async () => { setErr(null); setOk(null); setBusy('test'); try { setOk(await check(st.justKey!)); } catch (e: any) { setErr(e?.message ?? 'The key could not be tested.'); } setBusy(null); };
  return <>{st.justKey ? <><T>Key saved, ending in {st.justKey.slice(-4)}</T><Dim>Open a raw card in your binder and tap Get price to look up its condition.</Dim></> : <><Dim>Optional. With your own free JustTCG key, the app can look up a price for a card's exact condition. The free plan is for personal use and allows 100 lookups a day, 1,000 a month.</Dim><Btn icon="open-outline" label="Get a free key" onPress={() => openUrl('https://justtcg.com', st.say)} /><Field label="JustTCG key" placeholder="tcg_…" autoCapitalize="none" autoCorrect={false} autoComplete="off" secureTextEntry value={v} onChangeText={(x) => { setV(x); setErr(null); }} /></>}
    {err ? <Notice tone={C.down}>{err}</Notice> : ok && st.justKey ? <T style={{ color: C.up }}>{ok}</T> : null}
    {st.justKey ? <View style={{ flexDirection: 'row', gap: 10 }}><Btn style={{ flex: 1 }} label="Test key" busy={busy === 'test'} onPress={test} /><Btn style={{ flex: 1 }} kind="danger" label="Remove key" onPress={() => setDrop(true)} /></View> : <Btn kind="main" label="Save key" disabled={!v.trim()} busy={busy === 'save'} onPress={save} />}
    <Dim>The key is encrypted on this phone. It and JustTCG prices are left out of backups and exports.</Dim>
    {drop ? <Confirm title="Remove the key?" body="Prices you already saved stay on your cards." yes="Remove" danger onClose={() => setDrop(false)} onYes={async () => { await st.setJustKey(null); setOk(null); setErr(null); }} /> : null}</>;
}

export function Settings() {
  const st = useStore(); const { room } = useBar(); const [busy, setBusy] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null); const [backup, setBackup] = useState<Backup | null>(null); const [plan, setPlan] = useState<ImportPlan | null>(null); const [built, setBuilt] = useState<string | null>(null);
  useEffect(() => { builtOn(st.catalog).then(setBuilt); }, []);
  const run = (k: string, f: () => Promise<void>) => async () => { setErr(null); setBusy(k); try { await f(); } catch (e: any) { setErr(e?.message ?? 'That did not work. Nothing was changed.'); } finally { setBusy(null); } };
  const Sec = ({ title, children }: { title: string; children: React.ReactNode }) => <View style={[glass, { gap: 12, marginHorizontal: 16, marginBottom: 14, borderRadius: 22, padding: 16 }]}><H>{title}</H>{children}</View>;
  return <View style={{ flex: 1 }}><Top title="Settings" onBack={st.pop} /><ScrollView {...tucks} contentContainerStyle={{ paddingTop: 4, paddingBottom: room }}>
    {err ? <View style={{ padding: 16 }}><Notice tone={C.down}>{err}</Notice></View> : null}
    {Sec({ title: 'Prices', children: <><Dim>Use first</Dim><Chips><Chip label="TCGplayer (USD)" on={st.settings.prefer === 'tcgplayer'} onPress={() => st.set('prefer', 'tcgplayer')} /><Chip label="Cardmarket (EUR)" on={st.settings.prefer === 'cardmarket'} onPress={() => st.set('prefer', 'cardmarket')} /></Chips><Dim>If a card has no price there, the other one is used in its own currency. Takes effect at the next update.</Dim><Chips><Chip label={st.settings.auto ? 'Update when the app opens: on' : 'Update when the app opens: off'} on={st.settings.auto} onPress={() => st.set('auto', !st.settings.auto)} /></Chips><Dim>Every card is checked the first time you open the app each day. After that, cards checked in the last 12 hours are skipped. Update prices on Home checks every card.</Dim></> })}
    {Sec({ title: 'Condition prices', children: <JustKey /> })}
    {Sec({ title: 'Scanning', children: <><Chips><Chip label={`Scan sound: ${st.settings.sound ? 'on' : 'off'}`} on={st.settings.sound} onPress={() => st.set('sound', !st.settings.sound)} /></Chips><Dim>Plays a shutter sound when a card is added.</Dim></> })}
    {Sec({ title: 'New cards start as', children: <ConditionChips value={st.settings.condition} onChange={(c) => st.set('condition', c)} /> })}
    {CAN_BLUR ? Sec({ title: 'Look', children: <><Chips><Chip label={st.settings.blur ? 'Live blur: on' : 'Live blur: off'} on={st.settings.blur} onPress={() => st.set('blur', !st.settings.blur)} /></Chips><Dim>Blurs what slides behind the glass. Turn it off if scrolling feels slow on this phone.</Dim></> }) : null}
    {Sec({ title: 'Move cards in or out', children: <><Btn icon="download-outline" label="Import a CSV" busy={busy === 'in'} onPress={run('in', async () => { const t = await pickText(); if (t) setPlan(await planImport(st.catalog, t)); })} /><Dim>Reads exports from this app and most others that list name, set, number and quantity. You see the result before anything is saved.</Dim><Btn icon="grid-outline" label="Export a CSV" disabled={!st.items.length} busy={busy === 'csv'} onPress={run('csv', async () => shareText(`pokebinder-${today()}.csv`, await buildCsv(st.user), 'text/csv'))} /></> })}
    {Sec({ title: 'Backup', children: <><Dim>Your cards are only on this phone. Save a backup somewhere else, like Google Drive.</Dim><Btn icon="cloud-upload-outline" kind="main" label="Save a backup" busy={busy === 'bk'} onPress={run('bk', async () => shareText(`pokebinder-backup-${today()}.json`, await buildBackup(st.user), 'application/json'))} /><Btn icon="refresh-circle-outline" label="Restore a backup" busy={busy === 'rs'} onPress={run('rs', async () => { const t = await pickText(); if (t) setBackup(readBackup(t)); })} /></> })}
    {Sec({ title: 'Card list', children: <><Dim>{built ? `Built in on ${niceDate(built)}. ` : ''}Works offline. Check here after a new set comes out.</Dim><Btn icon="sparkles-outline" label="Check for new sets" busy={busy === 'new'} onPress={run('new', async () => { try { const a = await checkNewSets(st.catalog, st.client, 'en'), b = await checkNewSets(st.catalog, st.client, 'ja'); st.say(a.cards + b.cards ? `${a.cards + b.cards} new cards added.` : 'You already have every set.'); } catch { throw new Error('Could not reach the card service. Check your connection.'); } })} /></> })}
    {Sec({ title: 'About', children: <><Dim>Card data and prices come from TCGdex, a free open project. Prices originate from TCGplayer and Cardmarket and are a guide, not an appraisal. Condition prices come from JustTCG, if you add your own key.</Dim><Dim>PokéBinder is not made, sponsored or endorsed by Nintendo, The Pokémon Company, TCGplayer or Cardmarket.</Dim><Btn icon="open-outline" label="Visit TCGdex" onPress={() => openUrl('https://tcgdex.dev', st.say)} /></> })}
  </ScrollView>
    {backup ? <Confirm title="Replace everything?" body={`The backup from ${niceDate(backup.savedAt) || 'an unknown date'} has ${backup.lots.reduce((n, l) => n + l.qty, 0)} cards. It will replace the ${st.portfolio.cards} cards on this phone now.`} yes="Replace with backup" danger onClose={() => setBackup(null)} onYes={run('rs', async () => { await restoreBackup(st.user, backup); await st.reload(); st.say('Backup restored.'); })} /> : null}
    {plan ? <Sheet title="Check the import" onClose={() => setPlan(null)} footer={<Btn kind="main" disabled={!plan.copies.length} busy={busy === 'go'} label={`Add ${plan.copies.reduce((n, c) => n + c.qty, 0)} cards`} onPress={run('go', async () => { await runImport(st.user, plan); await st.reload(); setPlan(null); st.say('Import finished. Updating prices.'); void st.refresh(true); })} />}>
      <T>{plan.copies.reduce((n, c) => n + c.qty, 0)} cards found and ready to add to what you have.</T>{plan.unsure ? <Notice>{plan.unsure} {plan.unsure === 1 ? 'has' : 'have'} an unclear printing. {plan.unsure === 1 ? 'It' : 'They'} will be marked for you to check.</Notice> : null}{plan.unmatched.length ? <View style={{ gap: 4 }}><T style={{ color: C.warn }}>{plan.unmatched.length} not found, and won't be added:</T>{plan.unmatched.slice(0, 40).map((u) => <Dim key={u}>{u}</Dim>)}{plan.unmatched.length > 40 ? <Dim>and {plan.unmatched.length - 40} more</Dim> : null}</View> : null}{plan.problems.length ? <View style={{ gap: 4 }}><T style={{ color: C.warn }}>Worth knowing:</T>{plan.problems.slice(0, 40).map((u) => <Dim key={u}>{u}</Dim>)}</View> : null}</Sheet> : null}
  </View>;
}
