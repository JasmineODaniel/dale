import { useEffect, useRef, useState } from 'react';
import { store } from '../app/store';
import { DEFAULT_CONFIG } from '../sim/core/config';
import { createWorld } from '../sim/engine';
import type { GameState } from '../sim/core/types';
import { openFile, useSaves } from './panels/menu';
import { Act, Line } from './kit';
import { Street } from './street';

const word = (): string => {
  const a = ['amber', 'birch', 'copper', 'delta', 'ember', 'fern', 'harbour', 'indigo', 'juniper', 'lantern', 'maple', 'north', 'olive', 'pebble', 'river', 'saffron', 'tulip', 'willow'];
  const one = (): string => a[Math.floor(Math.random() * a.length)];
  return `${one()}-${one()}-${Math.floor(Math.random() * 90 + 10)}`;
};

export function Title() {
  const [country, setCountry] = useState(DEFAULT_CONFIG.country);
  const [seed, setSeed] = useState(word);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [show, setShow] = useState<GameState | null>(null);
  const [saves] = useSaves();
  const file = useRef<HTMLInputElement>(null);
  // A small country to look at while deciding. The real one is made when the dice are rolled.
  useEffect(() => {
    const t = setTimeout(() => setShow(createWorld('title', { population: 420 })), 60);
    return () => clearTimeout(t);
  }, []);
  const start = (): void => {
    setBusy(`Settling ${DEFAULT_CONFIG.population.toLocaleString('en-GB')} people`);
    setTimeout(() => store.begin(seed.trim() || word(), { country: country.trim() || DEFAULT_CONFIG.country }), 40);
  };
  const guard = (what: string, f: () => Promise<void>): void => {
    setBusy(what);
    setError('');
    f().catch((e: Error) => { setError(e.message); setBusy(''); });
  };
  const name = country.trim() || DEFAULT_CONFIG.country;
  return (
    <main className="title">
      {show && <div className="behind"><Street backdrop={{ g: show, district: 3 }} /></div>}
      <div className="front">
        <h1><span>Life in</span>{name}</h1>
        <p>Eight dice decide where you are born. After that it is mostly you, and partly everyone else.</p>
        <form onSubmit={(e) => { e.preventDefault(); if (!busy) start(); }}>
          <div className="pick"><label htmlFor="country">Name of the country</label><input id="country" value={country} maxLength={18} onChange={(e) => setCountry(e.target.value)} /></div>
          <div className="pick"><label htmlFor="seed">World seed</label><input id="seed" value={seed} maxLength={40} onChange={(e) => setSeed(e.target.value)} /></div>
          <button type="submit" className="btn main big" disabled={!!busy}>{busy || 'Roll for a life'}</button>
        </form>
        {error && <p className="note bad" role="alert">{error}</p>}
        {saves && saves.length > 0 && (
          <section>
            <h2>Carry on</h2>
            {saves.slice(0, 5).map((s) => <Line key={s.slot} title={s.title} note={`${s.detail}. ${new Date(s.savedAt).toLocaleDateString('en-GB', { dateStyle: 'medium' })}`} right="Load" onClick={() => guard('Loading', () => store.load(s.slot))} />)}
          </section>
        )}
        <Act onClick={() => file.current?.click()}>Open a saved file</Act>
        <input ref={file} type="file" accept=".dale,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) guard('Opening', () => openFile(f)); e.target.value = ''; }} />
      </div>
    </main>
  );
}
