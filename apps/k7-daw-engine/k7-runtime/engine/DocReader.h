// DocReader.h — a VALIDATED ProjectDoc read from JSON: the shape the Rust server hands the C ABI's `apply`.
// No check lives here (bounds, ids, paths are the Rust side's, docs/project.md beside k7-runtime-server): a
// field missing or mistyped is a bug of the writer and throws, rather than a default that plays silently.
// JUCE-free, so tests/ has it in a fast binary.

#pragma once

#include "ProjectDiff.h"
#include "ProjectDoc.h"
#include "SlotFootswitch.h"

#include <nlohmann/json.hpp>

namespace studio {

ProjectDoc readDoc(const nlohmann::json& j);

TrackDoc readTrack(const nlohmann::json& j);

PluginDoc readPlugin(const nlohmann::json& j);

ClipDoc readClip(const nlohmann::json& j);

AutomationDoc readAutomation(const nlohmann::json& j);

/** Which bus each send lands on, as the server planned it. */
std::vector<PlannedSend> readSendPlan(const nlohmann::json& j);

/** Throws when the plan names a track the document does not hold: the builder indexes the tracks by it. */
void checkSendPlan(const ProjectDoc& doc);

/** The server's change list for one apply, read like the document: the verdict, the warnings, the changes in order. */
ChangeList readChanges(const nlohmann::json& j);

/** The slot's footswitch carried by the document, unbound when it carries none. */
SlotFootswitch readFootswitch(const nlohmann::json& doc);

}  // namespace studio
