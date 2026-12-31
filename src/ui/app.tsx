import { useStore } from '../app/store';
import { Birth } from './birth';
import { Play, Toasts } from './play';
import { Title } from './title';

export function App() {
  const s = useStore();
  if (!s.game || s.screen === 'title') return <Title />;
  return <>{s.screen === 'birth' ? <Birth key={s.player.person} /> : <Play />}<Toasts /></>;
}
