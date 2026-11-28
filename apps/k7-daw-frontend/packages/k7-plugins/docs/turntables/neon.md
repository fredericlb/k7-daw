# The desk's neon

The desk is lit like a booth at night: each deck has a colour, and what is on glows in it. The
tokens are in `@studio/ui`'s `theme.css`; the class strings over them are in
`src/turntables/views/neon.ts`.

## Choices

| choice | why |
|---|---|
| deck A cyan (`--k7-neon-a`), deck B magenta (`--k7-neon-b`), the shared controls violet (`--k7-neon-mix`) | a hand knows its deck without reading; the two differ in lightness as well as hue, and the violet is the app's accent lifted |
| one variable, `--k7-neon`, set by `data-deck` on a deck, its fader, its tab and its pill of the foot bar | a control is written once and lights in the colour of where it stands |
| a lit control is filled with the neon and inked `--k7-neon-ink` | dark ink on each neon keeps 7:1; a glow around pale text does not carry contrast |
| a deck's colour on text is for letters, figures and edges; sentences stay `--k7-text` | each neon reaches 7:1 on the ground, so what is coloured stays readable |
| glow is a static shadow, on layers that do not move: the platter's halo is its own element under the turning disc | a shadow on a turning element is rasterised again each frame; nothing glows by animation, so reduced motion has nothing to stop |
| the waveform's colours are tokens read once when its loop starts | a canvas cannot take `var()`, and a computed style read per frame forces a style pass |
| the loop (keys, length, band on the waveform) is the deck's colour, the beats yellow and the bars orange | a loop belongs to a deck; the grid's two hues are what a DJ counts on |
| a meter keeps the three zone colours, the neon only its channel's edge | green, amber and red mean a level everywhere in the app |
| a hot cue keeps its series colour, with its own glow | the cue's colour names the button in every view |
