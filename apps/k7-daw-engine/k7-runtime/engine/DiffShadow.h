// DiffShadow — the C++ diff held against the Rust one while both exist: the server's change list is read and
// compared with the list this side computed, so a difference shows before it reaches a song.
// What a reader gets wrong: the ORDER of the params of one plugin is not part of the contract (the C++ map is
// unordered), and a list without snapshots (a full rebuild) is compared without them.

#pragma once

#include "ProjectDiff.h"

#include <nlohmann/json.hpp>
#include <string>

namespace studio {

// The empty string when the two agree, else the first difference, in words.
std::string diffShadowMismatch(const ProjectDiff& mine, const nlohmann::json& rust);

}  // namespace studio
