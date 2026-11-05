'use client';
import { useEffect, useState } from 'react';
import { APP_VERSION, BUILD, BUILD_DATE, nativeAppVersion } from '@/lib/version';

const useAppVersion = () => {
  const [app, setApp] = useState<string | null>(null);
  useEffect(() => setApp(nativeAppVersion()), []);
  return app;
};

/** "v1.0.0 · 3132989" (and "App 1.0.0" inside the iOS / Android app). */
export function VersionTag({ className = 'tiny muted', style }: { className?: string; style?: React.CSSProperties }) {
  const app = useAppVersion();
  return (
    <span className={className} style={style} title={BUILD_DATE ? `Built ${BUILD_DATE}` : undefined}>
      v{APP_VERSION} · {BUILD}{app ? ` · App ${app}` : ''}
    </span>
  );
}

/** A small "v1.0.0" badge for the side menu and the phone's top bar. */
export function VersionChip() {
  return <span className="version-chip" title={`Version ${APP_VERSION} · build ${BUILD}${BUILD_DATE ? ` · ${BUILD_DATE}` : ''}`}>v{APP_VERSION}</span>;
}

/** Profile → About this app. */
export function AboutApp() {
  const app = useAppVersion();
  const rows: [string, string][] = [['Version', APP_VERSION], ['Build', BUILD], ...(BUILD_DATE ? [['Built', BUILD_DATE] as [string, string]] : []), ...(app ? [['Mobile app', app] as [string, string]] : [])];
  return (
    <div className="card">
      <div className="card-head"><h2>About this app</h2><VersionChip /></div>
      <div className="card-pad stack-sm small">
        {rows.map(([k, v]) => <div key={k} className="row between"><span className="muted">{k}</span><span className="num" style={{ fontWeight: 600 }}>{v}</span></div>)}
        <div className="tiny muted">Tell support this version when reporting a problem.</div>
      </div>
    </div>
  );
}
