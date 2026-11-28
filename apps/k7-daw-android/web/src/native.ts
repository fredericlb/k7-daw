// native.ts — the two plugins this app's Kotlin half registers (MainActivity.kt): K7Runtime, the
// supervisor's channel (EnginePlugin.kt), and AppViews, the full-screen WebViews the studio apps
// load in over this page (AppViewsPlugin.kt). The iOS app's Swift half registers the same two, with the
// same methods and events (apps/k7-daw-ios/k7/EnginePlugin.swift, AppViews.swift). Typed here once; nothing else calls registerPlugin.

import { type PluginListenerHandle, registerPlugin } from "@capacitor/core";
import type {
  HostPairedDevice,
  HostPairRequest,
  HostState,
} from "@studio/engine-protocol/generated";
import standalone from "../../../k7-daw-backend/standalone.json";

/** The phone's own backend's ports, as BackendHost.kt starts it: the desktop app's, from the table both share. */
export const LOCAL_PORTS = `k7=${standalone.port}`;

export type PairRequest = HostPairRequest;
export type PairedDevice = HostPairedDevice;

/** The part of the supervisor's `state` frame this page reads, any key of it possibly absent. */
export type SupervisorState = Partial<
  Pick<
    HostState,
    | "status"
    | "enginePort"
    | "error"
    | "instances"
    | "lastHeartbeatOk"
    | "instanceCheck"
    | "pairRequests"
    | "pairedDevices"
  >
>;

interface K7RuntimePlugin {
  /** The latest snapshot and the engine's exit code, whichever are known yet. */
  getState(): Promise<{ state?: SupervisorState; engineExit?: number }>;
  /** One tray command: `pair.approve` / `pair.deny` / `pair.revoke` with an id. */
  command(options: { cmd: string; arg?: string }): Promise<void>;
  /** The active network's IPv4 — what a browser on the LAN dials. */
  lanAddress(): Promise<{ address?: string }>;
  /** How many CAs are trusted beyond the platform's set — Android's, or the bundle the iOS app ships. */
  casInfo(): Promise<{ count: number }>;
  /** Pick a certificate file and trust it; resolves once the supervisor has restarted with it. */
  importCa(): Promise<{ said: string; count: number }>;
  /** Trust the platform's set only again; resolves once the supervisor has restarted. */
  forgetCas(): Promise<{ count: number }>;
  /** Leave the app, which stops the supervisor and the engine. */
  quit(): Promise<void>;
  addListener(
    event: "state",
    listener: (state: SupervisorState) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    event: "engineExit",
    listener: (exit: { code: number }) => void,
  ): Promise<PluginListenerHandle>;
}

export const K7Runtime = registerPlugin<K7RuntimePlugin>("K7Runtime");

/** The phone's own backend: starting (unpacking with the fraction done, on a first run, then launching), ready, or failed with why. */
export interface BackendStatus {
  state: "starting" | "ready" | "failed";
  step?: "unpacking" | "launching";
  progress?: number;
  message?: string;
}

interface AppViewsPlugin {
  /** Show k7's view, creating it on first use; it loads the phone's own backend, once that answers. */
  show(): Promise<void>;
  /** Back to this page alone: the tray. The view keeps running, hidden. */
  hideAll(): Promise<void>;
  reload(): Promise<void>;
  /** Where the phone's own backend is (BackendHost.kt); `backend` events follow every change. */
  backend(): Promise<BackendStatus>;
  /** Start the phone's own backend again after it failed. */
  restartBackend(): Promise<void>;
  addListener(
    event: "backend",
    listener: (status: BackendStatus) => void,
  ): Promise<PluginListenerHandle>;
  /** The view's page did not load: nothing in it can reach k7's settings, so this page shows. */
  addListener(
    event: "loadError",
    listener: (failed: { message: string }) => void,
  ): Promise<PluginListenerHandle>;
}

export const AppViews = registerPlugin<AppViewsPlugin>("AppViews");
