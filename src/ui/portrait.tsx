import type { Look, Sex } from '../sim/core/types';
import { GREY_HAIR, HAIR, OUTFIT, SKIN } from '../render/palette';

const shade = (hex: string, k: number): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.min(255, Math.round(v * k))).join(',')})`;
};
const PAPER = ['#cfe3d8', '#f3dfb4', '#d7dfe9', '#efd2c6', '#dcd8ea', '#cfe4e6'];

/** A face drawn from the same record that dresses the figure in the street, and that ages with it. */
export function Portrait({ look, age, sex, size = 72, sad = false }: { look: Look; age: number; sex: Sex; size?: number; sad?: boolean }) {
  const skin = SKIN[look.skin];
  const hair = age > 66 ? GREY_HAIR : age > 50 ? shade(HAIR[look.hair], 1.35) : HAIR[look.hair];
  const line = shade(skin, 0.62);
  const kid = age < 13;
  const w = (kid ? 20.5 : 19) + (look.build - 50) * 0.05;
  const h = kid ? 22 : 24.5;
  const cy = kid ? 47 : 44;
  const s = look.style;
  return (
    <svg className="portrait" viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
      <rect width="100" height="100" fill={PAPER[look.outfit % PAPER.length]} />
      {s >= 3 && <path d={`M${50 - w - 5} ${cy}Q${50 - w - 7} ${cy - h - 8} 50 ${cy - h - 8}Q${50 + w + 7} ${cy - h - 8} ${50 + w + 5} ${cy}L${50 + w + (s === 4 ? 9 : 4)} ${s === 5 ? 70 : 84}H${50 - w - (s === 4 ? 9 : 4)}Z`} fill={shade(hair, 0.8)} />}
      <path d={`M${kid ? 22 : 13} 101Q${kid ? 24 : 16} 77 41 74H59Q${kid ? 76 : 84} 77 ${kid ? 78 : 87} 101Z`} fill={OUTFIT[look.outfit % OUTFIT.length]} />
      <path d="M41 60h18v13q-9 9-18 0Z" fill={shade(skin, 0.86)} />
      <ellipse cx={50 - w} cy={cy + 3} rx="4" ry="5.4" fill={shade(skin, 0.9)} />
      <ellipse cx={50 + w} cy={cy + 3} rx="4" ry="5.4" fill={shade(skin, 0.9)} />
      <path d={`M${50 - w} ${cy - 4}Q${50 - w} ${cy - h} 50 ${cy - h}Q${50 + w} ${cy - h} ${50 + w} ${cy - 4}Q${50 + w} ${cy + h * 0.78} 50 ${cy + h}Q${50 - w} ${cy + h * 0.78} ${50 - w} ${cy - 4}Z`} fill={skin} />
      <Hair style={s} w={w} h={h} cy={cy} fill={hair} thin={age > 58 && sex === 'm' && s < 2} />
      {[-1, 1].map((d) => (
        <g key={d}>
          <ellipse cx={50 + d * 8.4} cy={cy + 3} rx={kid ? 2.7 : 2.3} ry={kid ? 3.1 : 2.6} fill="#221a17" />
          <circle cx={50 + d * 8.4 + 0.8} cy={cy + 2} r="0.8" fill="#fff" />
          <path d={`M${50 + d * 4.8} ${cy - 3.4 + (sad ? -1.6 : 0)}Q${50 + d * 8.6} ${cy - 6} ${50 + d * 12.6} ${cy - 3.4 + (sad ? 1 : 0)}`} fill="none" stroke={shade(hair, 0.75)} strokeWidth="1.7" strokeLinecap="round" />
        </g>
      ))}
      <path d={`M50 ${cy + 4}q2.6 4.4-.6 5`} fill="none" stroke={line} strokeWidth="1.5" strokeLinecap="round" />
      <path d={sad ? `M44 ${cy + 16}Q50 ${cy + 12} 56 ${cy + 16}` : `M43.5 ${cy + 13}Q50 ${cy + 18} 56.5 ${cy + 13}`} fill="none" stroke={shade(skin, 0.5)} strokeWidth="1.9" strokeLinecap="round" />
      {age > 52 && <path d={`M${50 - w + 4} ${cy + 8}q3 1 3 4M${50 + w - 4} ${cy + 8}q-3 1-3 4M42 ${cy - 11}q8-2 16 0`} fill="none" stroke={line} strokeWidth="1" opacity=".55" />}
      {look.glasses && <g fill="none" stroke="#26302c" strokeWidth="1.7"><circle cx="41.4" cy={cy + 3} r="6" /><circle cx="58.6" cy={cy + 3} r="6" /><path d={`M47.4 ${cy + 3}h5.2`} /></g>}
    </svg>
  );
}

function Hair({ style, w, h, cy, fill, thin }: { style: number; w: number; h: number; cy: number; fill: string; thin: boolean }) {
  const l = 50 - w;
  const r = 50 + w;
  const top = cy - h;
  if (thin) return <path d={`M${l - 1} ${cy + 2}q-2-10 4-14q0 7-1 14ZM${r + 1} ${cy + 2}q2-10-4-14q0 7 1 14Z`} fill={fill} />;
  switch (style) {
    case 0: return <path d={`M${l - 1} ${cy - 3}Q${l - 3} ${top - 5} 50 ${top - 4}Q${r + 3} ${top - 5} ${r + 1} ${cy - 3}Q${r - 2} ${cy - 13} ${r - 6} ${cy - 14}Q50 ${cy - 17} ${l + 6} ${cy - 14}Q${l + 2} ${cy - 13} ${l - 1} ${cy - 3}Z`} fill={fill} />;
    case 1: return <path d={`M${l - 1} ${cy - 1}Q${l - 5} ${top - 9} 52 ${top - 8}Q${r + 6} ${top - 7} ${r + 1} ${cy - 1}Q${r - 1} ${cy - 11} ${r - 9} ${cy - 13}Q44 ${cy - 9} ${l + 5} ${cy - 14}Q${l + 1} ${cy - 10} ${l - 1} ${cy - 1}Z`} fill={fill} />;
    case 2: return <g fill={fill}>{[[-17, -14], [-11, -21], [-2, -25], [8, -23], [15, -17], [19, -8], [-20, -6], [0, -17]].map(([x, y], i) => <circle key={i} cx={50 + x * (w / 19)} cy={cy + y * (h / 24.5)} r="8" />)}</g>;
    case 3: return <path d={`M${l - 3} ${cy + 8}Q${l - 6} ${top - 8} 50 ${top - 7}Q${r + 6} ${top - 8} ${r + 3} ${cy + 8}Q${r} ${cy - 8} ${r - 8} ${cy - 12}Q54 ${cy - 10} 46 ${cy - 16}Q${l + 6} ${cy - 10} ${l - 3} ${cy + 8}Z`} fill={fill} />;
    case 4: return <g fill={fill}><path d={`M${l - 3} ${cy + 4}Q${l - 6} ${top - 9} 50 ${top - 8}Q${r + 6} ${top - 9} ${r + 3} ${cy + 4}Q${r - 1} ${cy - 13} 50 ${cy - 15}Q${l + 1} ${cy - 13} ${l - 3} ${cy + 4}Z`} /></g>;
    default: return <g fill={fill}><circle cx="50" cy={top - 9} r="8.5" /><path d={`M${l - 1} ${cy}Q${l - 4} ${top - 5} 50 ${top - 5}Q${r + 4} ${top - 5} ${r + 1} ${cy}Q${r - 3} ${cy - 13} 50 ${cy - 14}Q${l + 3} ${cy - 13} ${l - 1} ${cy}Z`} /></g>;
  }
}
