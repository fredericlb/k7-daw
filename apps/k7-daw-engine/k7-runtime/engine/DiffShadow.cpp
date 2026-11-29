#include "DiffShadow.h"

#include <algorithm>
#include <cstdio>
#include <sstream>
#include <vector>

namespace studio {
namespace {

const char* kindName(ChangeKind k) {
    switch (k) {
        case ChangeKind::TempoChanged: return "TempoChanged";
        case ChangeKind::TimeSignatureChanged: return "TimeSignatureChanged";
        case ChangeKind::MasterVolumeChanged: return "MasterVolumeChanged";
        case ChangeKind::MasterChainChanged: return "MasterChainChanged";
        case ChangeKind::SampleRateChanged: return "SampleRateChanged";
        case ChangeKind::TrackAdded: return "TrackAdded";
        case ChangeKind::TrackRemoved: return "TrackRemoved";
        case ChangeKind::TracksReordered: return "TracksReordered";
        case ChangeKind::TrackRenamed: return "TrackRenamed";
        case ChangeKind::TrackParamsChanged: return "TrackParamsChanged";
        case ChangeKind::TrackInputChanged: return "TrackInputChanged";
        case ChangeKind::TrackOutputChanged: return "TrackOutputChanged";
        case ChangeKind::ClipAdded: return "ClipAdded";
        case ChangeKind::ClipRemoved: return "ClipRemoved";
        case ChangeKind::ClipMoved: return "ClipMoved";
        case ChangeKind::PluginAdded: return "PluginAdded";
        case ChangeKind::PluginRemoved: return "PluginRemoved";
        case ChangeKind::PluginParamChanged: return "PluginParamChanged";
        case ChangeKind::PluginEnabledChanged: return "PluginEnabledChanged";
        case ChangeKind::PatternChanged: return "PatternChanged";
        case ChangeKind::PluginReloaded: return "PluginReloaded";
        case ChangeKind::AutomationChanged: return "AutomationChanged";
        case ChangeKind::SendsRewired: return "SendsRewired";
        case ChangeKind::SendLevelChanged: return "SendLevelChanged";
    }
    return "?";
}

std::string num(double v) {
    char buf[40];
    std::snprintf(buf, sizeof buf, "%.17g", v);
    return buf;
}

// One change as a line: the scalars it carries, and what each snapshot names when the list has them.
struct Line {
    std::string text;      // everything but the snapshots
    std::string snapshot;  // the identities of the snapshots, when compared
    bool paramRun = false;
    std::string run;       // the plugin a param run belongs to
};

std::string scalars(const std::string& kind, const std::string& track, const std::string& words, const std::string& param,
                    double value, bool enabled, double d, long a, long b, const std::string& plugin) {
    std::ostringstream s;
    s << kind << "|" << track << "|" << words << "|" << param << "|" << num(value) << "|" << enabled << "|" << num(d)
      << "|" << a << "|" << b << "|" << plugin;
    return s.str();
}

Line fromMine(const Change& c, bool withSnapshots) {
    Line l;
    // `enabled` is read by one kind only; the positional initialisers of the others leave it false.
    l.text = scalars(kindName(c.kind), c.trackId, describe(c), c.paramName, c.paramValue,
                     c.kind == ChangeKind::PluginEnabledChanged && c.enabled, c.doubleValue, c.intA, c.intB, c.pluginId);
    if (withSnapshots)
        l.snapshot = (c.track ? "T:" + c.track->id : "") + (c.clip ? "C:" + c.clip->id + "/" + c.clip->source : "") +
                     (c.plugin ? "P:" + c.plugin->id : "") +
                     (c.automation ? "A:" + c.automation->param + "/" + c.automation->pluginId : "");
    l.paramRun = c.kind == ChangeKind::PluginParamChanged;
    l.run = c.trackId + "/" + c.pluginId;
    return l;
}

Line fromRust(const nlohmann::json& j, bool withSnapshots) {
    Line l;
    l.text = scalars(j.at("kind"), j.at("trackId"), j.at("text"), j.at("paramName"), j.at("paramValue"),
                     j.at("kind") == "PluginEnabledChanged" && j.at("enabled").get<bool>(), j.at("doubleValue"), j.at("intA"),
                     j.at("intB"), j.at("pluginId"));
    if (withSnapshots)
        l.snapshot = (j.contains("track") ? "T:" + j["track"].at("id").get<std::string>() : "") +
                     (j.contains("clip") ? "C:" + j["clip"].at("id").get<std::string>() + "/" + j["clip"].at("source").get<std::string>() : "") +
                     (j.contains("plugin") ? "P:" + j["plugin"].at("id").get<std::string>() : "") +
                     (j.contains("automation") ? "A:" + j["automation"].at("param").get<std::string>() + "/" +
                                                    j["automation"].at("pluginId").get<std::string>() : "");
    l.paramRun = j.at("kind") == "PluginParamChanged";
    l.run = j.at("trackId").get<std::string>() + "/" + j.at("pluginId").get<std::string>();
    return l;
}

// A run of one plugin's param changes is in no order: sort it, so the unordered map on this side agrees.
void settleRuns(std::vector<Line>& lines) {
    for (size_t i = 0; i < lines.size();) {
        size_t end = i + 1;
        while (lines[i].paramRun && end < lines.size() && lines[end].paramRun && lines[end].run == lines[i].run) ++end;
        std::sort(lines.begin() + (long)i, lines.begin() + (long)end,
                  [](const Line& a, const Line& b) { return a.text < b.text; });
        i = end;
    }
}

}  // namespace

std::string diffShadowMismatch(const ProjectDiff& mine, const nlohmann::json& rust) {
    const bool full = needsFullRebuild(mine);
    if (rust.at("fullRebuild").get<bool>() != full)
        return std::string("the verdict differs: mine ") + (full ? "rebuild" : "in place") + ", the server's the other";
    // A rebuild's list is told without snapshots: only the words are compared.
    std::vector<Line> a, b;
    for (const auto& c : mine) a.push_back(fromMine(c, !full));
    for (const auto& c : rust.at("changes")) b.push_back(fromRust(c, !full));
    settleRuns(a);
    settleRuns(b);
    if (a.size() != b.size())
        return "the lists differ in length: " + std::to_string(a.size()) + " here, " + std::to_string(b.size()) + " there";
    for (size_t i = 0; i < a.size(); ++i) {
        if (a[i].text != b[i].text) return "change " + std::to_string(i) + " differs: " + a[i].text + " <> " + b[i].text;
        if (a[i].snapshot != b[i].snapshot)
            return "change " + std::to_string(i) + " names another snapshot: " + a[i].snapshot + " <> " + b[i].snapshot;
    }
    return {};
}

}  // namespace studio
