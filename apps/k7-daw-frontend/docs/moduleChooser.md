# moduleChooser — which module, which engine

The `+` on a graph arrow, a right-click on bare canvas and a node's engine pill all open one popin,
`ModuleChooser.tsx`: the modules in a column, the highlighted module's engines in a second, and on the
right the card it will be and the sentence its file ends with. What it lists is `ModulePicker.tsx`'s
(the catalogue filed namespace → type → category, the inputs, a new curve, the search), so the
reasons in [commandBar.md](commandBar.md) for what is and is not offered hold here unchanged.

| choice | why |
|---|---|
| a popin, not a cascading menu | a sampled orchestra is one module with eight engines; a menu shows a name per row and nothing of what it sounds like, so picking `harp` meant knowing it was under `strings` |
| the engine is a column of its own, chosen WITH the module | a node born on the wrong engine and switched afterwards loads two instruments; the default engine is first and is picked without a `node engine` |
| the preview is the real card (`ModulePreview`), its panel read off the files as the module builder reads it | a picture of a card would drift from the card; an engine without a panel of its own wears its module's |
| the words are the comment a module file ENDS with, read by the catalogue (`apps/k7-daw-wasm/song/docs/moduleCatalogue.md`) | it is the convention every k7-core module already follows, and the one place a download's size and licence are told |
| a search also finds a module by its engines' names | `violin` must find the strings |
| the node's engine pill opens the same popin with its module fixed; the presets keep their own list beside it | an engine is chosen by what it is, a preset by its name in a long list: the two asked for different shapes, and one dropdown holding both hid the first |
