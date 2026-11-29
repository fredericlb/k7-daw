// LibraryDownloads.tsx — the Library page's download manager: what is coming down now, then the sampled instruments
// this device's engine keeps, reached through the desktop backend or the phone app, whichever runs it.
// A browser on another machine has no engine of its own here, so it shows the downloads alone (../../docs/projects.md).

import {
  engineCall,
  onAndroid,
  useEngineSnapshot,
} from "../settings/androidEngine";
import { DownloadsSection } from "../settings/DownloadsSection";
import { engineCommand, useDesktopEngine } from "../settings/desktopEngine";
import { InstrumentsSection } from "../settings/InstrumentsSection";

/** The phone's engine: its snapshot over the app's channel, its commands through the same. */
function PhoneInstruments() {
  const state = useEngineSnapshot()?.state ?? null;
  return (
    <InstrumentsSection
      snapshot={state}
      send={(cmd, name) => void engineCall("command", { cmd, arg: name })}
    />
  );
}

/** The desktop app's engine, when this page's backend runs one; nothing otherwise. */
function DesktopInstruments() {
  const engine = useDesktopEngine();
  if (!engine) return null;
  return <InstrumentsSection snapshot={engine.snapshot} send={engineCommand} />;
}

export function LibraryDownloads() {
  return (
    <div className="flex flex-col gap-5">
      <DownloadsSection />
      {onAndroid ? <PhoneInstruments /> : <DesktopInstruments />}
    </div>
  );
}
