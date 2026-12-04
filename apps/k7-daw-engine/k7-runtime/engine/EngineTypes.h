#pragma once

// The shared Tracktion/JUCE include and the aliases every internal TU uses — INTERNAL, so server/ must never include it and stays JUCE-free.

#include <tracktion_engine/tracktion_engine.h>

#include <filesystem>

namespace te = tracktion::engine;   // engine model: Engine, Edit, AudioFile, ClipPosition…
namespace tt = tracktion;           // core time types: TimePosition, TimeDuration, TimeRange, BeatPosition
namespace fs = std::filesystem;

namespace studio {

// Tracktion caps a plugin list (16 on a track, 4 on the master) and refuses one more in silence; every engine here lifts it (docs/engineHost.md).
inline te::EditLimits editLimits() {
    te::EditLimits limits;
    limits.maxPluginsOnTrack = limits.maxNumMasterPlugins = limits.maxPluginsOnClip = 1024;
    return limits;
}

}  // namespace studio
