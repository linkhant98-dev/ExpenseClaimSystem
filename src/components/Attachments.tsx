'use client';
import { useRef, useState } from 'react';
import { Icon } from './ui';
import { compressImage, downloadUrl } from '@/lib/client';
import type { Attachment } from '@/lib/types';

export interface Pending { key: string; file: File; url: string }

/** Pick photos (camera or gallery), screenshots or PDFs. */
export function FilePicker({ onFiles, busy }: { onFiles: (files: File[]) => void; busy?: boolean }) {
  const cam = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = async (list: FileList | null) => {
    if (!list?.length) return;
    onFiles(await Promise.all([...list].map(compressImage)));
  };
  return (
    <div className={`drop${over ? ' on' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}>
      <div className="row wrap" style={{ justifyContent: 'center' }}>
        <button type="button" className="btn sm" onClick={() => cam.current?.click()} disabled={busy}><Icon name="camera" /> Take photo</button>
        <button type="button" className="btn sm" onClick={() => pick.current?.click()} disabled={busy}><Icon name="clip" /> Choose files</button>
      </div>
      <div className="tiny" style={{ marginTop: 8 }}>{busy ? 'Uploading…' : 'Receipts, screenshots or PDF · drag and drop works too'}</div>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { take(e.target.files); e.target.value = ''; }} />
      <input ref={pick} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { take(e.target.files); e.target.value = ''; }} />
    </div>
  );
}

export function Thumbs({ saved = [], pending = [], onRemove, onRemovePending }: {
  saved?: Attachment[]; pending?: Pending[]; onRemove?: (a: Attachment) => void; onRemovePending?: (p: Pending) => void;
}) {
  const [view, setView] = useState<Attachment | null>(null);
  if (!saved.length && !pending.length) return null;
  return (
    <>
      <div className="thumbs">
        {saved.map((a) => (
          <div key={a.id} className="thumb" onClick={() => setView(a)} title={a.filename}>
            {a.mime.startsWith('image/') && !/hei[cf]/.test(a.mime) ? <img src={`/api/attachments/${a.id}`} alt={a.filename} loading="lazy" /> : <div className="pdf">{a.mime === 'application/pdf' ? 'PDF' : 'FILE'}<br /><span className="muted" style={{ fontWeight: 500 }}>{a.filename}</span></div>}
            {onRemove && <button type="button" className="x" aria-label="Remove" onClick={(e) => { e.stopPropagation(); onRemove(a); }}>×</button>}
          </div>
        ))}
        {pending.map((p) => (
          <div key={p.key} className="thumb" title={p.file.name}>
            {p.file.type.startsWith('image/') ? <img src={p.url} alt={p.file.name} /> : <div className="pdf">PDF<br /><span className="muted" style={{ fontWeight: 500 }}>{p.file.name}</span></div>}
            {onRemovePending && <button type="button" className="x" aria-label="Remove" onClick={() => onRemovePending(p)}>×</button>}
          </div>
        ))}
      </div>
      {view && (
        <div className="viewer" onClick={() => setView(null)}>
          <div className="viewer-bar" onClick={(e) => e.stopPropagation()}>
            <span className="ellipsis small">{view.filename}</span>
            <div className="row">
              <button className="btn sm" onClick={() => downloadUrl(`/api/attachments/${view.id}?download=1`, view.filename)}><Icon name="download" /> Save</button>
              <button className="btn sm" onClick={() => setView(null)}><Icon name="x" /></button>
            </div>
          </div>
          <div className="viewer-body" onClick={(e) => e.stopPropagation()}>
            {view.mime === 'application/pdf' ? <iframe src={`/api/attachments/${view.id}`} title={view.filename} /> : <img src={`/api/attachments/${view.id}`} alt={view.filename} />}
          </div>
        </div>
      )}
    </>
  );
}
