# The master's loudness

The master meter reads the mix's loudness in LUFS (ITU-R BS.1770, EBU R128) beside its peak level:
momentary (400 ms), short-term (3 s) and integrated over the run. Streaming services play a song at
about −14 LUFS integrated, so this is the number a mix is judged by, where a peak meter says nothing.

| choice | why |
|---|---|
| the engine K-weights and squares, the Rust server windows and gates | the filter must run on every sample, on the audio thread; the windows, the gates and the dB are rules over 100 ms numbers, and they belong with the server's other logic (`apps/k7-daw-backend/packages/k7-runtime-server/src/server/loudness.rs`) |
| one mean square per 100 ms block, through a ring the session owns | BS.1770's 400 ms gating blocks overlap by 75 %, so 100 ms blocks rebuild them exactly; a ring in the session outlives a rebuild of the master list, as the broadcast ring does |
| the tap after the output gain, before the broadcast tap | it measures what leaves for the interface, and the broadcast tap may clear the block when the output is silenced |
| the blocks drained on every timer tick, idle or not | a session waking up would otherwise send seconds of stale blocks into its momentary window |
| the integrated reading restarts when playback starts | it describes the pass just heard, as the clip light does; the gating blocks of a run are made of its own blocks only |
| no reading while an engine sends no blocks | an engine without the tap would otherwise show a meter stuck on "—" |
| channels weighted 1, surround weights unused | the master is stereo |
