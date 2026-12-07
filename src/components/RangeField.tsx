import { useEffect, useRef } from 'react';

interface Props {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  display: string;
  /** fires continuously while dragging */
  onInput: (v: number) => void;
  /** fires once on release (the native "change" event) */
  onCommit: () => void;
}

export function RangeField({ id, label, min, max, step, value, display, onInput, onCommit }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  const commit = useRef(onCommit);
  commit.current = onCommit;
  useEffect(() => {
    const el = ref.current!;
    const h = () => commit.current();
    el.addEventListener('change', h);
    return () => el.removeEventListener('change', h);
  }, []);
  return (
    <label className="row" htmlFor={id}>
      <span style={{ width: 62 }}>{label}</span>
      <input ref={ref} id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onInput(+e.target.value)} />
      <output id={`${id}Out`}>{display}</output>
    </label>
  );
}
