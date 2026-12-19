// LoudnessTapPlugin.h — a Tracktion plugin on the MASTER list that K-weights the mix (ITU-R BS.1770) and pushes
// its mean square, summed over the channels, once per 100 ms block into a ring its session owns.
// What a reader gets wrong: no LUFS is computed here; the filter is KWeighting.h's, the windows the Rust server's (docs/loudness.md).

#pragma once

#include "KWeighting.h"
#include "PatternSchedule.h"
// The module header, not a path into a build tree — same reason as WaveformTapPlugin.h.
#include <tracktion_engine/tracktion_engine.h>

#include <atomic>

namespace studio {

// The 100 ms blocks of K-weighted mean square, the audio thread pushing and the state timer draining.
using LoudnessRing = SpscRing<float, 512>;

class LoudnessTapPlugin : public tracktion::engine::Plugin {
public:
    LoudnessTapPlugin(tracktion::engine::PluginCreationInfo info)
        : Plugin(std::move(info))
    {
        setProcessingEnabled(true);
    }

    ~LoudnessTapPlugin() override
    {
        notifyListenersOfDeletion();
    }

    static const char* getPluginName()               { return "Loudness Tap"; }
    static const char* xmlTypeName;
    static juce::ValueTree create();

    juce::String getName() const override                 { return "Loudness Tap"; }
    juce::String getPluginType() override                  { return xmlTypeName; }
    juce::String getShortName(int) override                { return "LuTap"; }
    juce::String getSelectableDescription() override       { return "Loudness Tap Plugin"; }
    bool canBeDisabled() override                          { return false; }
    bool shouldMeasureCpuUsage() const noexcept override   { return false; }
    bool noTail() override                                 { return true; }
    bool takesAudioInput() override                        { return true; }
    bool producesAudioWhenNoAudioInput() override          { return false; }

    // Unchanged, as the broadcast tap's: it sits on the master list and must not alter what leaves.
    int getNumOutputChannelsGivenInputs(int numInputChannels) override
    {
        return numInputChannels;
    }

    void initialise(const tracktion::engine::PluginInitialisationInfo& info) override;
    void deinitialise() override {}
    void applyToBuffer(const tracktion::engine::PluginRenderContext& ctx) override;
    void restorePluginStateFromValueTree(const juce::ValueTree&) override {}

    // Set before the plugin joins the list, so no audio callback sees the null.
    void setRing(LoudnessRing* ring) { ring_.store(ring, std::memory_order_relaxed); }

private:
    std::atomic<LoudnessRing*> ring_{nullptr};
    LoudnessBlocks blocks_;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(LoudnessTapPlugin)
};

}  // namespace studio
