// SendPlan.h — a muted track that sends is a ROUTING, not a muted lane: the one predicate the builder reads on a
// document, live overlay and all. The plan itself (which bus each send lands on) arrives in the document, made by
// the server (apps/k7-daw-backend/packages/k7-runtime-server/docs/diff.md); the builder never makes one.

#pragma once

#include "ProjectDoc.h"

namespace studio {

// A muted track that sends feeds its bus INSTEAD of the mix: its first destination is where its output goes.
inline bool feedsBusOnly(const TrackDoc& t) {
    if (!t.mute) return false;
    for (const auto& s : t.sends)
        if (s.enabled) return true;
    return false;
}

}  // namespace studio
