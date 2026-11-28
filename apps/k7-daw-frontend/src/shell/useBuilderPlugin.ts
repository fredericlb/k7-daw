// useBuilderPlugin.ts — the LIVE plugin behind the module the builder is open on, found in the graph and
// watched while it is. The unwatch is paired with the watch in an effect of its own, and another
// module's plugin is let go at once.

import { moduleKeyFromPath } from "@studio/k7-wasm/module";
import type { BuilderPane } from "@studio/ui-module-builder";
import { type RefObject, useEffect, useState } from "react";
import type { useEngineLink } from "../hooks/useEngineLink";
import { libraryModuleRef } from "../libraryTree";
import { SHELL_SCOPE } from "../queries/client";
import { graphQuery } from "../queries/graph";
import type { useCommandRunner } from "./useCommandRunner";

interface UseBuilderPluginDeps {
  builder: { path: string; pane: BuilderPane } | null;
  listPresets: ReturnType<typeof useEngineLink>["listPresets"];
  queryClient: ReturnType<typeof useCommandRunner>["queryClient"];
  reloadKeyRef: RefObject<number>;
  requestPluginParams: ReturnType<typeof useEngineLink>["requestPluginParams"];
  watchPluginParams: ReturnType<typeof useEngineLink>["watchPluginParams"];
}

export function useBuilderPlugin(d: UseBuilderPluginDeps) {
  const {
    builder,
    listPresets,
    queryClient,
    reloadKeyRef,
    requestPluginParams,
    watchPluginParams,
  } = d;
  /** The LIVE plugin behind the builder's module, matched on the chain step's NAME — see docs/moduleBuilder.md. */
  const [builderPlugin, setBuilderPlugin] = useState<{
    module: string;
    pluginId: string;
  } | null>(null);
  /** Find the open project's node of the builder's module and watch its plugin — `watchPluginParams` is what makes the values LIVE. */
  useEffect(() => {
    if (!builder) return void setBuilderPlugin(null);
    // The key a chain would write — `amps/neural-amp-modeler`, or `@k7-core/audio/amps/nam` for a library module (`@studio/k7-wasm/consts`).
    const module =
      libraryModuleRef(builder.path) ?? moduleKeyFromPath(builder.path);
    if (!module) return void setBuilderPlugin(null);
    // Another module's plugin is let go at once: a graph that keeps failing would otherwise leave it watched.
    setBuilderPlugin((cur) => (cur?.module === module ? cur : null));
    let cancelled = false;
    void queryClient
      .fetchQuery(graphQuery(SHELL_SCOPE, reloadKeyRef.current))
      .then((g) => {
        if (cancelled) return;
        const step = Object.values(g.chains ?? {})
          .flatMap((c) => c.use ?? [])
          .find((s) => s.module === module && s.pluginId);
        setBuilderPlugin(
          step?.pluginId ? { module, pluginId: step.pluginId } : null,
        );
      })
      .catch(() => {
        if (!cancelled) setBuilderPlugin(null);
      });
    return () => {
      cancelled = true;
    };
  }, [builder, queryClient]);

  // …and once one is found, ask for it and keep it coming — its own effect, so the unwatch is paired with the watch.
  useEffect(() => {
    if (!builderPlugin) return;
    const { module, pluginId } = builderPlugin;
    requestPluginParams(pluginId);
    watchPluginParams(pluginId, true);
    listPresets(module);
    return () => watchPluginParams(pluginId, false);
  }, [builderPlugin, requestPluginParams, watchPluginParams, listPresets]);
  return { builderPlugin };
}
