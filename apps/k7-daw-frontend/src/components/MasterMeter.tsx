// MasterMeter — the mix as it leaves for the interface, in the project bar: ONE lane holding the
// meter, the output fader's handle and the unity mark, plus a red light that stays on if
// anything clipped during the last playback; a tablet in portrait draws it as a knob whose arc is the meter.
//
// A LEAF that subscribes to the engine store itself, which is what the store exists for: the frame
// arrives at 20 Hz, and a value read in App would re-render the whole tree twenty times a second
// to move a bar eight pixels. See engineStore.ts, and docs/masterMeter.md for the Fix button.

// The arithmetic is SHARED: the DJ desk draws the same meter off the same frames — docs/masterMeter.md.
import {
  clipLatch,
  FLOOR_DB,
  type MeterZone,
  meterFill,
  meterZone,
  newPass,
  nextPeakMark,
  type PeakMark,
  peakHold,
  peakMarkLevel,
} from "@studio/engine-browser/meter";
import { useEngineState } from "@studio/engine-browser/store";
import { MASTER_MAX_DB } from "@studio/k7-wasm/consts";
import { Knob } from "@studio/ui/knob";
import { cn } from "@studio/ui/lib/utils";
import { Slider } from "@studio/ui/slider";
import {
  type Ref,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { TARGET_DB } from "../gainTrim";
import { m } from "../paraglide/messages.js";
import { LoudnessReadout } from "./LoudnessReadout";

/** The bottom of the FADER, which is not the bottom of the field: below -60 dB a fader spends its travel on inaudible (docs/masterMeter.md). */
const FADER_MIN_DB = -60;
/** The handle's width in pixels, which the unity mark has to know: a range insets its thumb by half of it at each end. */
const THUMB_PX = 4;
/** Where 0 dB sits on the travel, as the CENTRE of a thumb at that value rather than as a plain fraction of the track. */
const UNITY_LEFT = (() => {
  const f = (0 - FADER_MIN_DB) / (MASTER_MAX_DB - FADER_MIN_DB);
  return `calc(${(f * 100).toFixed(3)}% + ${((0.5 - f) * THUMB_PX).toFixed(2)}px)`;
})();

/** The bar's fill per zone: k7's meter tokens (index.css), the same three the desk and the graph wear. */
const ZONE_FILL: Record<MeterZone, string> = {
  ok: "bg-meter-ok",
  hot: "bg-meter-hot",
  clip: "bg-meter-clip",
};

/** What the Fix button knows and nothing else does — a handle, the peak being folded during render at 20 Hz; `take` marks the offer spent. */
export interface MasterMeterHandle {
  /** The pass's loudest, and whether there is anything to offer about it. */
  pass(): { peak: number; offered: boolean };
  take(): void;
}

export function MasterMeter({
  className,
  onFix,
  master,
  onMaster,
  knob = false,
  ref,
}: {
  className?: string;
  /** Drawn as a knob (a tablet in portrait): the arc fills with the live level, red while it clips, the value under it. */
  knob?: boolean;
  /** Bring the OUTPUT down until the last pass's peak would have sat at -6 dB — a CALLBACK, this component being a leaf (gainTrim.ts). */
  onFix?: () => void;
  /** The song's output level in dB and how to write it: the PROJECT's value, so it survives a stop; absent draws no fader. */
  master?: number;
  /** `live` while the fader is held: heard, not written; the release calls it without. */
  onMaster?: (db: number, live?: boolean) => void;
  ref?: Ref<MasterMeterHandle>;
}) {
  const db = useEngineState((s) => s.master);
  const overload = useEngineState((s) => s.masterClipped);
  const consoleOverload = useEngineState((s) => !!s.consoleClipped);
  const playing = useEngineState((s) => s.playing);

  /** The light, held for the whole of a playback and cleared on the RISING EDGE of `playing`, so it stays lit after you stop. */
  const [clipped, setClipped] = useState(false);
  /** The same latch for the sum going INTO the console's buss: an over the output fader cannot fix, so it has no Fix (docs/masterMeter.md). */
  const [consoleClipped, setConsoleClipped] = useState(false);
  /** Whether the offer has already been taken for this pass — set on the CLICK, an offer taken being one that should stop being made. */
  const [fixed, setFixed] = useState(false);
  const wasPlaying = useRef(playing);
  useEffect(() => {
    setClipped((lit) => clipLatch(lit, overload, playing, wasPlaying.current));
    setConsoleClipped((lit) =>
      clipLatch(lit, consoleOverload, playing, wasPlaying.current),
    );
    // …and a new pass makes the offer fresh again, on the same edge that clears the light.
    if (newPass(playing, wasPlaying.current)) setFixed(false);
    wasPlaying.current = playing;
  }, [overload, consoleOverload, playing]);

  /** …and the loudest it got, a REF written during render: it cannot be asked for at click time, when `master` reads silence. */
  const peak = useRef(FLOOR_DB);
  peak.current = peakHold(peak.current, db, playing, wasPlaying.current);

  /** The peak MARK, the bar's own ballistics: held, then released, computed here with the frame rather than eased in CSS (docs/meters.md). */
  const mark = useRef<PeakMark>({ db: FLOOR_DB, at: 0 });
  const now = performance.now();
  mark.current = nextPeakMark(
    mark.current,
    db,
    now,
    newPass(playing, wasPlaying.current),
  );
  const markDb = peakMarkLevel(mark.current, now);

  // …and the same two facts the button is drawn from, for the command; the peak is a ref, so it is fresh whenever it is asked for.
  useImperativeHandle(
    ref,
    (): MasterMeterHandle => ({
      pass: () => ({ peak: peak.current, offered: clipped && !fixed }),
      take: () => setFixed(true),
    }),
    [clipped, fixed],
  );

  /** What the fader SHOWS while it is being dragged, before the file has answered — optimistic, like the mixer's knobs. */
  const [dragged, setDragged] = useState<number | null>(null);
  // A fresh document is the TRIGGER, not a value this body reads — the same shape `useGridCaret`'s `resetKey` has.

  // biome-ignore lint/correctness/useExhaustiveDependencies: `master` is the trigger, not a read.
  useEffect(() => setDragged(null), [master]);
  const level = dragged ?? master ?? 0;

  const w = meterFill(db);
  /** Whether there is a fader at all: a share has no project to write to, and then the lane is a meter alone. */
  const fader = master !== undefined && onMaster !== undefined;
  // Drawn while the transport rolls: stopped, no frame moves it, and a mark frozen mid-fall would read as a level.
  const showMark = playing && markDb > FLOOR_DB;
  // The number, for anyone who wants it exactly — a bar answers "how loud", never "how much".
  const reading =
    m["meter.reading"]({
      value: db <= FLOOR_DB ? m["meter.silence"]() : `${db.toFixed(1)} dB`,
    }) +
    // The mark's value in words too: it sits under the fader, whose tooltip is the one that shows.
    (showMark
      ? `, ${m["meter.peak"]({ value: `${markDb.toFixed(1)} dB` })}`
      : "") +
    (clipped ? m["meter.clipped"]() : "");

  /** Drawn only while lit: it names WHERE the mix clipped, and with no console it can never light. */
  const consoleTag = consoleClipped && (
    <span
      title={m["meter.consoleClipped"]()}
      className="shrink-0 rounded border border-meter-clip/40 px-1 py-px font-medium text-[11px] text-meter-clip leading-none"
    >
      {m["meter.console"]()}
    </span>
  );

  if (knob && fader)
    return (
      <div className={cn("flex items-center gap-1.5", className)}>
        {/* The output as a knob: the pointer is the level set, the arc the level heard. */}
        <Knob
          label={m["shell.masterVolume"]()}
          size={36}
          value={level}
          min={FADER_MIN_DB}
          max={MASTER_MAX_DB}
          step={0.5}
          snap={0.5}
          defaultValue={0}
          pointer
          fill={w}
          fillColor={ZONE_STROKE[clipped ? "clip" : meterZone(db)]}
          valueClassName={clipped ? "text-meter-clip" : undefined}
          format={(v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}`}
          title={m["meter.hint"]({
            reading,
            level: `${level > 0 ? "+" : ""}${level.toFixed(1)}`,
            max: MASTER_MAX_DB,
          })}
          onValueChange={(v) => {
            setDragged(v);
            onMaster?.(v, true);
          }}
          onValueCommit={(v) => onMaster?.(v)}
        />
        {consoleTag}
        {clipped && !fixed && onFix && (
          <button
            type="button"
            onClick={() => {
              setFixed(true);
              onFix();
            }}
            title={m["meter.fixHint"]({ target: TARGET_DB })}
            className="shrink-0 rounded border border-meter-clip/40 px-1 py-px font-medium text-[11px] text-meter-clip leading-none hover:bg-meter-clip/10"
          >
            fix
          </button>
        )}
      </div>
    );

  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      {/* ONE lane: the meter is the fader's track, and the handle rides on the reading it sets (docs/masterMeter.md). */}
      <div className="relative h-1.5 w-24" title={reading}>
        <div className="absolute inset-0 overflow-hidden rounded-full bg-fg-1/15">
          {/* SCALED from the left, not resized, and with no transition: a 20 Hz value lands, it does not chase (docs/meters.md). */}
          <div
            className={cn(
              "absolute inset-0 origin-left",
              ZONE_FILL[meterZone(db)],
            )}
            style={{ transform: `scaleX(${w})` }}
          />
          {/* The PEAK MARK: a full-width layer whose left edge is the line, translated by its own width's fraction — no layout per frame. */}
          {showMark && (
            <div
              aria-hidden="true"
              className={cn(
                "absolute inset-0 border-l-2",
                meterZone(markDb) === "ok"
                  ? "border-fg-1/80"
                  : meterZone(markDb) === "hot"
                    ? "border-meter-hot"
                    : "border-meter-clip",
              )}
              style={{
                transform: `translateX(calc(${meterFill(markDb) * 100}% - 1px))`,
              }}
            />
          )}
        </div>
        {/* UNITY — the one point of the travel worth finding without reading the number, and the handle covers it when it is there. */}
        {fader && (
          <span
            aria-hidden="true"
            className="-translate-x-1/2 -translate-y-1/2 absolute top-1/2 h-2.5 w-px bg-fg-1/40"
            style={{ left: UNITY_LEFT }}
          />
        )}
        {/* THE FADER — a native range over the bar, transparent track, `onChange` painting and the release committing (docs/masterMeter.md). */}
        {fader && (
          <Slider
            min={FADER_MIN_DB}
            max={MASTER_MAX_DB}
            step={0.5}
            value={level}
            label={m["shell.masterVolume"]()}
            title={m["meter.hint"]({
              reading,
              level: `${level > 0 ? "+" : ""}${level.toFixed(1)}`,
              max: MASTER_MAX_DB,
            })}
            onValueChange={(v) => {
              setDragged(v);
              onMaster?.(v, true);
            }}
            onValueCommit={(v) => onMaster?.(v)}
            // A HANDLE and no track of its own, through per-browser pseudo-elements since there is no standard one — both written, or Firefox draws none.
            className={cn(
              "absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-full bg-transparent",
              "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus",
              "[&::-webkit-slider-thumb]:h-2.5 [&::-webkit-slider-thumb]:w-1 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-[1px] [&::-webkit-slider-thumb]:bg-fg-1 [&::-webkit-slider-thumb]:shadow-[0_0_0_1px] [&::-webkit-slider-thumb]:shadow-ground",
              "[&::-moz-range-thumb]:h-2.5 [&::-moz-range-thumb]:w-1 [&::-moz-range-thumb]:appearance-none [&::-moz-range-thumb]:rounded-[1px] [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-fg-1 [&::-moz-range-thumb]:shadow-[0_0_0_1px] [&::-moz-range-thumb]:shadow-ground",
            )}
          />
        )}
      </div>
      {/* Always drawn, dark when nothing clipped: a light only there when it is on cannot be looked at to check. */}
      <span
        role="img"
        aria-label={clipped ? m["meter.didClip"]() : m["meter.noClip"]()}
        className={cn(
          "shrink-0",
          // Lit is a larger square, unlit a small round dot: the shape says it as the colour does.
          clipped
            ? "h-2 w-2 rounded-[1px] bg-meter-clip shadow-[0_0_4px_1px] shadow-meter-clip/60"
            : "h-1.5 w-1.5 rounded-full bg-fg-1/20",
        )}
      />
      {consoleTag}
      <LoudnessReadout />
      {/* …and unlike the light this one comes and goes: it is an offer to act, not a reading to be checked (docs/masterMeter.md). */}
      {clipped && !fixed && onFix && (
        <button
          type="button"
          onClick={() => {
            setFixed(true);
            onFix();
          }}
          title={m["meter.fixHint"]({ target: TARGET_DB })}
          className="shrink-0 rounded border border-meter-clip/40 px-1 py-px font-medium text-[11px] text-meter-clip leading-none hover:bg-meter-clip/10"
        >
          fix
        </button>
      )}
      {/* The number, tabular so the row does not shuffle as the digits change under a drag. */}
      {fader && (
        <span className="w-8 shrink-0 text-right font-mono text-[11px] text-fg-2 tabular-nums">
          {level > 0 ? "+" : ""}
          {level.toFixed(1)}
        </span>
      )}
    </div>
  );
}

/** The arc's colour per zone; a clip latched for the pass paints it red until the next one starts. */
const ZONE_STROKE: Record<MeterZone, string> = {
  ok: "var(--color-meter-ok)",
  hot: "var(--color-meter-hot)",
  clip: "var(--color-meter-clip)",
};
