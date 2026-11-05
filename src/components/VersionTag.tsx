'use client';
import { useEffect, useState } from 'react';
import { APP_VERSION, BUILD, BUILD_DATE, nativeAppVersion } from '@/lib/version';

/** "v1.0.0 · 3132989" (and "App 1.0.0" inside the iOS / Android app). */
export function VersionTag({ className = 'tiny muted', style }: { className?: string; style?: React.CSSProperties }) {
  const [app, setApp] = useState<string | null>(null);
  useEffect(() => setApp(nativeAppVersion()), []);
  return (
    <span className={className} style={style} title={BUILD_DATE ? `Built ${BUILD_DATE}` : undefined}>
      v{APP_VERSION} · {BUILD}{app ? ` · App ${app}` : ''}
    </span>
  );
}
