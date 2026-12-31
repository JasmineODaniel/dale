import type { SaveSummary } from '../sim/save';

/**
 * Saved games live in the browser's own database, compressed. If the browser refuses to open one
 * (some private windows do), saves last until the tab is closed and the game says so.
 */
const DB = 'life-in-dale';
const STORE = 'saves';
interface Row {
  slot: string;
  summary: SaveSummary;
  data: Blob;
}
const memory = new Map<string, Row>();
let opened: Promise<IDBDatabase | null> | null = null;

function open(): Promise<IDBDatabase | null> {
  opened ??= new Promise((ok) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'slot' });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
    } catch {
      ok(null);
    }
  });
  return opened;
}
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  return new Promise((ok, fail) => {
    const tx = db.transaction(STORE, mode);
    const r = f(tx.objectStore(STORE));
    tx.oncomplete = () => ok(r.result);
    tx.onerror = tx.onabort = () => fail(tx.error ?? new Error('The browser could not store the game.'));
  });
}

export const canKeepSaves = async (): Promise<boolean> => (await open()) !== null;

export async function pack(text: string): Promise<Blob> {
  return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
}
export async function unpack(data: Blob): Promise<string> {
  const head = new Uint8Array(await data.slice(0, 2).arrayBuffer());
  if (head[0] !== 0x1f || head[1] !== 0x8b) return data.text();
  return new Response(data.stream().pipeThrough(new DecompressionStream('gzip'))).text();
}

export async function putSave(summary: SaveSummary, text: string): Promise<void> {
  const row: Row = { slot: summary.slot, summary, data: await pack(text) };
  if (await canKeepSaves()) await run('readwrite', (s) => s.put(row));
  else memory.set(row.slot, row);
}
export async function getSave(slot: string): Promise<string | null> {
  const row = (await canKeepSaves()) ? ((await run('readonly', (s) => s.get(slot))) as Row | null) : memory.get(slot);
  return row ? unpack(row.data) : null;
}
export async function dropSave(slot: string): Promise<void> {
  if (await canKeepSaves()) await run('readwrite', (s) => s.delete(slot));
  else memory.delete(slot);
}
export async function listSaves(): Promise<SaveSummary[]> {
  const rows = (await canKeepSaves()) ? ((await run('readonly', (s) => s.getAll())) as Row[]) : [...memory.values()];
  return rows.map((r) => r.summary).sort((a, b) => b.savedAt - a.savedAt);
}
