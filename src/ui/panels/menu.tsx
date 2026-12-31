import { useEffect, useRef, useState } from 'react';
import { store } from '../../app/store';
import { canKeepSaves, dropSave, listSaves, pack, unpack } from '../../app/storage';
import { deserialise, serialise, type SaveSummary } from '../../sim/save';
import { fullName } from '../../sim/core/query';
import { Act, Line, Section, Sure } from '../kit';

/** Pages that embed the game usually refuse downloads, so the button is only offered on its own page. */
const FRAMED = window.self !== window.top;

export function useSaves(): [SaveSummary[] | null, () => void, boolean] {
  const [list, setList] = useState<SaveSummary[] | null>(null);
  const [keeps, setKeeps] = useState(true);
  const refresh = (): void => void listSaves().then(setList).catch(() => setList([]));
  useEffect(() => {
    refresh();
    void canKeepSaves().then(setKeeps);
  }, []);
  return [list, refresh, keeps];
}

export async function openFile(f: File): Promise<void> {
  store.adopt(deserialise(await unpack(f)));
}

export function MenuPanel() {
  const g = store.game!;
  const [saves, refresh, keeps] = useSaves();
  const [busy, setBusy] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const act = (what: string, f: () => Promise<void>): void => {
    setBusy(what);
    void f().catch((e: Error) => store.toast(e.message, 'bad')).finally(() => { setBusy(''); refresh(); });
  };
  const download = async (): Promise<void> => {
    const blob = await pack(serialise(g));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${store.me.first}-${store.me.last}.dale`.toLowerCase();
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  return (
    <>
      <Section title="Save" note={keeps ? 'The game also saves by itself twice a year and when you leave.' : 'This browser window will not store games. Saves last until you close it, so ' + (FRAMED ? 'play from the project itself to keep one.' : 'download a copy to keep one.')}>
        <div className="acts">
          <Act kind="main" blocked={busy || null} onClick={() => act('Saving', () => store.save(`save-${Date.now()}`))}>Save now</Act>
          {!FRAMED && <Act onClick={() => act('Preparing the file', download)}>Download a copy</Act>}
          <Act onClick={() => file.current?.click()}>Open a file</Act>
          <input ref={file} type="file" accept=".dale,.json" hidden aria-label="Saved game file" onChange={(e) => { const f = e.target.files?.[0]; if (f) act('Opening', () => openFile(f)); e.target.value = ''; }} />
        </div>
      </Section>
      <Section title="Saved games">
        {saves?.map((s) => (
          <div key={s.slot} className="staff">
            <Line title={s.title} note={`${s.slot === 'auto' ? 'Automatic. ' : ''}${s.detail}. ${new Date(s.savedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}`} right="Load" onClick={() => act('Loading', () => store.load(s.slot))} />
            {s.slot !== 'auto' && <Sure ask="Delete this save?" onClick={() => act('Deleting', () => dropSave(s.slot))}>Delete</Sure>}
          </div>
        ))}
        {saves?.length === 0 && <p className="note">None yet.</p>}
      </Section>
      <Section title="Players" note={`Several people can live in ${g.config.country} at once, taking turns at this screen. Time runs for everybody together.`}>
        {g.players.map((p) => <Line key={p.id} title={`${p.name}: ${fullName(g.people[p.person])}`} note={p.over ? 'Life ended' : p.id === store.seat ? 'Playing now' : 'Press to take over'} right={p.id === store.seat ? 'You' : 'Switch'} onClick={() => p.id !== store.seat && store.takeSeat(p.id)} />)}
        <Act onClick={() => store.addPlayer()} blocked={g.players.length >= 4 ? 'Four is the most' : null}>Add a player</Act>
      </Section>
      <Section title="Leave">
        <Act onClick={() => store.quit()}>Save and go to the title page</Act>
      </Section>
    </>
  );
}
