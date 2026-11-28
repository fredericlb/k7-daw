// labels.ts — every word the module builder draws, in English; a host in another language hands its own table to
// `BuilderLabelsProvider`. One a reader would get wrong: what the Rust checks and the host answer is passed through as it is.

import { createContext, useContext } from "react";
import type { WidgetType } from "./moduleUi";

export const ENGLISH = {
  back: "Back",
  titleModule: (name: string) => `Module editor — module · ${name}`,
  titleBase: (name: string) => `Module editor — base module · ${name}`,
  factoryPresetsHint: "the plugin's factory presets",
  preset: "Preset",
  programs: "Programs",
  factoryPresets: "Factory presets",
  statusListed: "listed",
  statusFavorite: "first",
  statusHidden: "hidden",
  statusHint:
    "how the completions treat this module — listed, first, or not at all",
  readOnly: "read-only",
  edit: "Edit",
  reloadHint:
    "reload the module's files from disk — after an edit made outside the builder",
  reload: "Reload from disk",
  saveHint: "save the module's files — Ctrl+S",
  save: "Save",
  presetApplied: (name: string) => `preset: ${name}`,
  openFailed: (path: string) => `couldn't open ${path}`,
  loading: "loading…",
  newFile: "(new)",
  tabNotRead: "not read yet",
  tabNotThere: "doesn't exist yet — saving creates it",
  tabNotServed: "this host does not serve it",
  tabParameters: "parameters",
  tabNote: (label: string, note: string) => `${label} — ${note}`,
  engine: "engine",
  engineSaveFirst: "save first — the other engine opens on its own files",
  engineDefaultHint: (engine: string) =>
    `${engine} — the default: what a node runs until it picks another`,
  engineHint: (engine: string) =>
    `${engine} — its own panel, widgets and presets`,
  moduleTab: "module",
  moduleTabHint:
    "the module's own file — its label, and which engine is the default",
  shapeHorizontal: (max: number) => `Horizontal · ≤${max} rows`,
  shapeVertical: (max: number) => `Vertical · ≤${max} cols`,
  shapeSeed: "Create the vertical layout",
  shapeBoth: (max: number) =>
    `This panel is ${max} columns or fewer: it serves both shapes.`,
  add: "Add",
  addKind: (kind: string) => `Add ${kind}`,
  autoOrganize: "Auto organize",
  autoOrganizeHint: (n: number) =>
    `Replace the panel with ${n} parameters sorted into tabs, guessed from their names`,
  noParameters:
    "No parameters to organize — scan the plugin or open a module that declares some",
  aiOrganize: "AI organize",
  aiOrganizeHint: (n: number) =>
    `Ask Claude to design a panel for ${n} parameters, with screens where a picture helps`,
  cols: "Columns",
  rows: "Rows",
  fewer: (label: string) => `Fewer: ${label}`,
  more: (label: string) => `More: ${label}`,
  rearrangeTitle: "Rearrange the panel?",
  rearrangeBody:
    "It is replaced by a layout taken from the parameter list; what is drawn here is lost. Ctrl+Z in the code brings it back.",
  rearrange: "Rearrange",
  unparsable:
    "This panel couldn't be parsed for visual editing — edit it as text on the left. Fixing it re-enables the grid.",
  tabEmpty: (name: string) =>
    `"${name}" is empty — add a widget above and it lands on this tab.`,
  gridEmpty:
    "Empty grid — add a widget above, then drag to place and resize it.",
  cut: "Cut",
  copy: "Copy",
  paste: "Paste",
  everyTab: "Every tab",
  everyTabHint: "Widgets drawn on every tab",
  tabNameHint: (max: number) => `The tab's name — at most ${max} characters`,
  moveUp: "Move up",
  moveDown: "Move down",
  removeThisTab: "Remove this tab",
  addTabHint: "Add a tab",
  splitTabsHint:
    "Split the panel into tabs — what is on it becomes the first one",
  tab: "Tab",
  addTabs: "Add tabs",
  removeTabTitle: (name: string) => `Remove the "${name}" tab?`,
  removeTabBodyOne:
    "Its widget goes with it. Ctrl+Z in the code brings it back.",
  removeTabBody: (n: number) =>
    `Its ${n} widgets go with it. Ctrl+Z in the code brings it back.`,
  remove: "Remove",
  deleteWidget: "Delete widget",
  delete: "Delete",
  fieldType: "Type",
  fieldText: "Text",
  fieldDrawnBy: "Drawn by",
  fieldColor: "Color",
  fieldSwitch: "On/off param",
  unbind: "Unbind",
  fieldInvert: "Param is a mute / bypass",
  invertHint: "on while the param is off",
  fieldBound: "Bound param",
  fieldCrossfade: "Crossfade dry",
  stopCrossfade: "Stop crossfading",
  fieldLabel: "Label",
  optional: "(optional)",
  fieldFile: "File",
  pickParameter: "(pick a parameter)",
  fieldFilesLegacy: "Files (legacy)",
  parameterSettings: "(the parameter's settings)",
  fieldSource: "Source",
  output: "Output",
  input: "Input",
  fieldMin: "Min",
  fieldMax: "Max",
  fieldStep: "Step",
  fieldCurve: "Curve",
  none: "(none)",
  dragParameter: "drag a parameter here",
  dragHint: "drag onto a widget, or onto empty grid",
  filter: "filter…",
  scanHint:
    "Load this module's plugin and read its parameters — takes a few seconds",
  scanning: "reading…",
  scan: "Plugin",
  nativeUiHint:
    "Open the plugin's own window — a separate instance, on the engine's machine. Nothing touched in it is saved.",
  opening: "opening…",
  nativeUi: "Native UI",
  snapshotHint:
    "Keep the plugin's current state as a named base in the module's base/ folder — for plugins whose sound is not in their parameters",
  capturing: "capturing…",
  snapshot: "Snapshot a base",
  noParamsScan:
    "no parameters known — the project instantiates no plugin for this module. Ask the plugin itself with the button above.",
  noParams:
    "no parameters known — the module sets none, and the engine has no live plugin to ask",
  nothingMatches: (q: string) => `nothing matches "${q}"`,
  rowSettings: (list: string) => `settings: ${list}`,
  rowRange: (min: number, max: number) => `range ${min}…${max}`,
  rowDefault: (value: string) => `default ${value}`,
  settingsCount: (n: number) => `${n} settings`,
  boundHint: "bound to a widget in the UI grid",
  scanCannot:
    "this machine cannot load that plugin — the engine's log says which of the two it is: not found, or refused to instantiate. That is a licence or an installation, not the plugin.",
  scanRead: (n: number) => `${n} parameters read from the plugin`,
  scanEmpty: "the plugin loads and publishes no parameter to its host",
  scanFailed: (error: string) => `cannot read: ${error}`,
  windowOpen:
    "the plugin's window is open on the engine's machine — that is a separate instance, and nothing touched there is saved",
  windowFailed: (error: string) => `cannot open: ${error}`,
  keepTitle: "Keep the plugin's current state",
  keepBody: "It is written into base/, where a parameter can then bind to it.",
  keepPlaceholder: "the base's name",
  keep: "Keep",
  baseNeedsName: "a base carries a name",
  baseBadName: 'no / \\ : * ? " < > | — it is a file name',
  baseKept: (path: string) => `base kept: ${path}`,
  baseFailed: (error: string) => `could not keep the base: ${error}`,
  saved: (path: string) => `saved ${path}`,
  savedNotPublished: (error: string) => `saved, but not published — ${error}`,
  leaveTitle: "Leave without saving?",
  leaveBody:
    "The module's files are changed here, and Save writes them together.",
  leave: "Leave",
  reloadTitle: "Reload from disk?",
  reloadBody:
    "The module's files are changed here. Reloading throws those changes away and shows the files as they are on disk now.",
  reloadConfirm: "Reload",
  reloaded: "module files reloaded from disk",
  aiHasPanel:
    "This module already has a panel. Update it — Claude changes what you describe and keeps the rest — or reset it, and Claude designs a new one from the parameters alone.",
  aiReset: "Reset",
  aiUpdate: "Update",
  aiCopy: "Copy for Claude Code",
  aiUpdateTitle: "AI organize — update",
  aiUpdateBody:
    "What should change? Claude keeps every widget you do not mention where it is.\nCtrl+Z in the code brings the old panel back.",
  aiUpdatePlaceholder:
    "e.g. move the filter to its own page, make the cutoff a big knob",
  aiSayWhat: "say what should change",
  aiNewBody: (n: number) =>
    `Claude draws a new panel from the ${n} parameters, with screens where a picture helps.\nAnything in particular? Leave empty to let it choose.`,
  aiReplaceBody: (n: number) =>
    `Claude draws a new panel from the ${n} parameters, with screens where a picture helps. It REPLACES the panel and widgets.js; Ctrl+Z in the code brings them back.\nAnything in particular? Leave empty to let it choose.`,
  aiNewPlaceholder: "e.g. one page, a big filter screen, leave the MIDI out",
  aiGo: "Organize",
  aiCopied: (where: string) =>
    `Prompt copied — paste it into Claude Code in the repository holding ${where}. It writes the file itself; once the change reaches the studio (save there, then update here), the builder's ↻ Refresh shows it.`,
  aiCopyFailed: (error: string) => `Could not copy the prompt: ${error}`,
  aiSending: "Sending the module…",
  aiBadScript: (error: string) => `widgets_js does not compile: ${error}`,
  aiNoScript: "the panel draws screens and this host keeps no widgets.js",
  aiDone: "AI organize: panel replaced — Save to keep it",
  aiFailed: (error: string) => `AI organize failed: ${error}`,
  channelPair: (list: string) => `channels ${list}`,
  channelOne: (list: string) => `channel ${list}`,
  noInput: "no input",
  mono: "mono",
  stereo: "stereo",
  inputHint: "which of the interface's inputs this module listens on",
  monoInputs: "Mono inputs",
  stereoPairs: "Stereo pairs",
  pair: "pair",
  split: "split",
  noInterface: "no interface answering — the engine lists the inputs",
  pairingWarn:
    "pairing regroups the interface — a module on the old channels goes silent",
  splittingWarn:
    "splitting regroups the interface — a module on the old channels goes silent",
  splitOutOf: (channel: number, device: string) =>
    `channel ${channel} — out of ${device}`,
  assemblyUnread: (path: string, error: string) =>
    `could not read ${path}: ${error}`,
  assemblyReadOnly: "read-only — this template is in the library",
  editEllipsis: "Edit…",
  savedState: "Saved",
  close: "Close",
  colMember: "member",
  colParam: "param",
  colValue: "value",
  colBox: "on the box",
  promote: "promote",
  assemblyNoParams: "this template's members declare no params",
  assemblyReading: "reading the template's graph…",
  /** The widget kinds, as the palette and the inspector name them. */
  kinds: {
    knob: "Knob",
    slider: "Slider",
    fader: "Fader",
    toggle: "Toggle",
    dropdown: "Dropdown",
    filepicker: "File",
    button: "Button",
    number: "Number",
    meter: "Meter",
    waveform: "Waveform",
    lcdscreen: "LCD screen",
    label: "Label",
    group: "Group",
    tap: "Tap",
  } as Record<WidgetType, string>,
};

export type BuilderLabels = typeof ENGLISH;

const Labels = createContext<BuilderLabels>(ENGLISH);

/** Hands the builder its words: wrap whichever of its screens the host mounts. */
export const BuilderLabelsProvider = Labels.Provider;

export const useBuilderLabels = (): BuilderLabels => useContext(Labels);
