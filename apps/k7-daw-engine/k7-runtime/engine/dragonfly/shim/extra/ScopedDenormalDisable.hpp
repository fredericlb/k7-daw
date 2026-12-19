// ScopedDenormalDisable.hpp — DPF's guard made a no-op: the engine already flushes denormals around a plugin.
// A reader would get wrong that denormals go unhandled: DragonflyPlugin::applyToBuffer holds juce::ScopedNoDenormals.

#pragma once

struct ScopedDenormalDisable {
    ScopedDenormalDisable() noexcept {}
};
