// ProjectDiff — the changes between two ProjectDocs, as the server sent them: computed in Rust, read by DocReader,
// applied by EngineHost::apply. The identity rules (what is "the same plugin", what forces a rebuild) are the
// server's, in apps/k7-daw-backend/packages/k7-runtime-server/docs/diff.md; nothing here decides them.
// What a reader gets wrong: a list that forces a rebuild carries no snapshots, since the rebuild reads the document.

#pragma once

#include <optional>
#include <string>
#include <vector>

#include "ProjectDoc.h"

namespace studio {

enum class ChangeKind {
    // Global — some of these force a full rebuild (ChangeList::fullRebuild).
    TempoChanged,
    TimeSignatureChanged,
    MasterVolumeChanged,      // the song's output fader — applied in place, no rebuild
    MasterChainChanged,       // the MIX -> OUT run — forces full rebuild (ChangeList::fullRebuild)
    SampleRateChanged,        // forces full rebuild: the device must reopen

    // Structural
    TrackAdded,
    TrackRemoved,
    TracksReordered,          // the same tracks in another order — forces full rebuild, lanes are found by index
    TrackRenamed,
    TrackParamsChanged,       // volume / pan / mute — applied in place
    TrackInputChanged,        // live input channels / monitor mode — applied in place
    TrackOutputChanged,       // which interface pair the track LEAVES by — applied in place, see docs/cueOutput.md

    // Track contents
    ClipAdded,
    ClipRemoved,
    ClipMoved,                // same clip, new start/length
    PluginAdded,
    PluginRemoved,
    PluginParamChanged,
    PluginEnabledChanged,     // bypass toggled — applied in place, like a param
    PatternChanged,           // a pattern lane's source edited — applied in place, so the lane keeps its time
    PluginReloaded,           // its preset, model, IR, record or second input moved — reloaded in place, the instance kept
    AutomationChanged,        // coarse for now: whole lane replaced

    // Sends — which bus each lands on is decided for the whole song at once, by the server (the document's sendPlan)
    SendsRewired,             // the routing changed: a send added, removed, re-aimed, or a sending track muted — forces full rebuild
    SendLevelChanged,         // only levels moved on this track — applied in place on its aux sends
};

struct Change {
    ChangeKind kind;
    std::string trackId;      // which track (empty for global changes)

    // New-state snapshots, populated per `kind`; they are copies so apply() outlives the docs that produced them.
    std::optional<TrackDoc> track;
    std::optional<ClipDoc> clip;
    std::optional<PluginDoc> plugin;
    std::optional<AutomationDoc> automation;

    // For PluginParamChanged.
    std::string paramName;
    double paramValue = 0.0;

    // For PluginEnabledChanged: the plugin's new bypass state.
    bool enabled = true;

    // Global scalars (tempo / time sig).
    double doubleValue = 0.0;
    int intA = 0, intB = 0;

    // For PluginParamChanged: the plugin by id alone.
    std::string pluginId;

    // The one-liner the page's log shows ("~ track drums renamed"), made by the server.
    std::string text;
};

using ProjectDiff = std::vector<Change>;

// What the server computed for one apply: whether the song must be built again, what to say, and the changes in order.
struct ChangeList {
    bool fullRebuild = false;
    std::vector<std::string> warnings;   // a key two entries answered to: said under the apply's build, so they stay standing
    ProjectDiff changes;
};

}  // namespace studio
