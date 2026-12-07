import { useEffect, useRef } from 'react';
import { boundsOf, normRot, type Pt } from '../lib/geom';
import type { Fit } from '../lib/fit';
import { shapeAt, type Shape } from '../lib/shapes';
import { cssVar, useThemeTick } from './useTheme';

interface Props {
  fit: Fit;
  shape: Shape;
  index: number;
  pressed: boolean;
  onPick: () => void;
}

/** One auto-fit option: a thumbnail of outline + route, match %, length and rotation. */
export function FitThumb({ fit, shape, index, pressed, onPick }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useThemeTick();

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const w = c.clientWidth || 80;
    const r = window.devicePixelRatio || 1;
    c.width = w * r;
    c.height = w * r;
    const x = c.getContext('2d')!;
    x.setTransform(r, 0, 0, r, 0, 0);
    const out = shapeAt(shape, fit.cx, fit.cy, fit.rot, fit.size);
    const { minx, miny, maxx, maxy } = boundsOf([...out, ...fit.line]);
    const k = (w - 12) / Math.max(maxx - minx, maxy - miny);
    const ox = (w - (maxx - minx) * k) / 2;
    const oy = (w - (maxy - miny) * k) / 2;
    const P = ([px, py]: Pt): Pt => [ox + (px - minx) * k, w - oy - (py - miny) * k];
    const path = (pts: Pt[]) => {
      x.beginPath();
      pts.forEach((p, i) => {
        const [sx, sy] = P(p);
        if (i) x.lineTo(sx, sy);
        else x.moveTo(sx, sy);
      });
    };
    x.lineJoin = 'round';
    x.lineCap = 'round';
    path(out);
    x.strokeStyle = cssVar('--muted');
    x.lineWidth = 1;
    x.setLineDash([3, 3]);
    x.stroke();
    x.setLineDash([]);
    path(fit.line);
    x.strokeStyle = cssVar('--route');
    x.lineWidth = 2;
    x.stroke();
  }, [fit, shape, theme]);

  return (
    <button
      type="button"
      className="fit"
      aria-pressed={pressed}
      aria-label={`Placement ${index + 1}: ${fit.match}% match, ${(fit.len / 1000).toFixed(1)} km, rotated ${normRot(fit.rot)} degrees`}
      onClick={onPick}
    >
      <canvas ref={ref} />
      <b className={fit.match >= 70 ? 'match-good' : 'match-warn'}>{fit.match}%</b>
      <span>{`${(fit.len / 1000).toFixed(1)} km · ${normRot(fit.rot)}°`}</span>
    </button>
  );
}
