'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon, useApp } from './ui';
import { compressImage } from '@/lib/client';

/** Profile → Signature: upload an image or draw with finger/mouse. Used on claim forms (PDF). */
export function SignatureCard() {
  const { user, setUser, toast } = useApp();
  const [has, setHas] = useState(user.hasSignature);
  const [v, setV] = useState(0); // refreshes the preview after a change
  const [drawing, setDrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const upload = async (blob: Blob, name: string) => {
    setBusy(true);
    try {
      const fd = new FormData(); fd.append('file', blob, name);
      const r = await fetch('/api/profile/signature', { method: 'POST', body: fd });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || 'Upload failed');
      setHas(true); setV((x) => x + 1); setUser({ ...user, hasSignature: true }); setDrawing(false); toast('Signature saved');
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!confirm('Remove your signature?')) return;
    await fetch('/api/profile/signature', { method: 'DELETE', headers: { 'content-type': 'application/json' } });
    setHas(false); setUser({ ...user, hasSignature: false }); toast('Signature removed');
  };

  return (
    <div className="card">
      <div className="card-head"><h2>Signature</h2>{has ? <span className="badge t-green">Saved</span> : <span className="badge t-gray">Not set</span>}</div>
      <div className="card-pad stack-sm">
        <div className="small muted">Printed on claim and advance forms (PDF) where you claimed, approved or paid. Only those forms use it.</div>
        {has && !drawing && <div className="sig-box"><img src={`/api/profile/signature?v=${v}`} alt="Your signature" /></div>}
        {drawing && <DrawPad busy={busy} onCancel={() => setDrawing(false)} onSave={(b) => upload(b, 'signature.png')} />}
        {!drawing && (
          <div className="row wrap">
            <button className="btn sm" onClick={() => setDrawing(true)} disabled={busy}><Icon name="send" /> Draw signature</button>
            <button className="btn sm" onClick={() => file.current?.click()} disabled={busy}><Icon name="clip" /> Upload image</button>
            {has && <button className="btn sm ghost danger" onClick={remove} disabled={busy}>Remove</button>}
            <input ref={file} type="file" accept="image/png,image/jpeg" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(await compressImage(f), f.name); }} />
          </div>
        )}
        <div className="tiny muted">Tip: sign in dark ink on white paper and take a photo, or draw it here. A PNG with a transparent background looks best.</div>
      </div>
    </div>
  );
}

/** Canvas for drawing a signature; saves a transparent PNG with the drawing trimmed. */
function DrawPad({ busy, onCancel, onSave }: { busy: boolean; onCancel: () => void; onSave: (b: Blob) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [empty, setEmpty] = useState(true);
  useEffect(() => {
    const cv = ref.current!, dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth, h = cv.clientHeight;
    cv.width = w * dpr; cv.height = h * dpr;
    const ctx = cv.getContext('2d')!;
    ctx.scale(dpr, dpr); ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0b2a6b';
    let down = false, last: { x: number; y: number } | null = null;
    const pt = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const start = (e: PointerEvent) => { down = true; last = pt(e); cv.setPointerCapture(e.pointerId); e.preventDefault(); };
    const move = (e: PointerEvent) => {
      if (!down || !last) return;
      const p = pt(e);
      ctx.beginPath(); ctx.moveTo(last.x, last.y);
      ctx.quadraticCurveTo(last.x, last.y, (last.x + p.x) / 2, (last.y + p.y) / 2); ctx.lineTo(p.x, p.y); ctx.stroke();
      last = p; setEmpty(false); e.preventDefault();
    };
    const end = () => { down = false; last = null; };
    cv.addEventListener('pointerdown', start); cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', end); cv.addEventListener('pointerleave', end);
    return () => { cv.removeEventListener('pointerdown', start); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', end); cv.removeEventListener('pointerleave', end); };
  }, []);
  const clear = () => { const cv = ref.current!; cv.getContext('2d')!.clearRect(0, 0, cv.width, cv.height); setEmpty(true); };
  const save = () => {
    // Trim the empty space around the drawing.
    const cv = ref.current!, ctx = cv.getContext('2d')!, d = ctx.getImageData(0, 0, cv.width, cv.height).data;
    let x0 = cv.width, y0 = cv.height, x1 = 0, y1 = 0;
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
    const pad = 8, w = Math.max(1, x1 - x0 + pad * 2), h = Math.max(1, y1 - y0 + pad * 2);
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    out.getContext('2d')!.drawImage(cv, x0 - pad, y0 - pad, w, h, 0, 0, w, h);
    out.toBlob((b) => b && onSave(b), 'image/png');
  };
  return (
    <div className="stack-sm">
      <canvas ref={ref} className="sig-pad" aria-label="Draw your signature here" />
      <div className="row wrap">
        <button className="btn primary sm" onClick={save} disabled={busy || empty}>{busy ? 'Saving…' : 'Save signature'}</button>
        <button className="btn sm" onClick={clear} disabled={busy}>Clear</button>
        <button className="btn sm ghost" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </div>
  );
}
