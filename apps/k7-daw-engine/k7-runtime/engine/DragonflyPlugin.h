// DragonflyPlugin.h — Dragonfly Reverb's four models as built-ins: Hall, Room, Plate and Early Reflections.
// Each knob is Dragonfly's own, in its own unit, under its own label; the DSP is studio_dragonfly's (dragonfly/).
// A reader would get wrong that "Dry Level" is heard in k7: a module's @mix holds it at 0 (docs/mix.md, docs/dragonflyPlugin.md).

#pragma once

#include <tracktion_engine/tracktion_engine.h>

#include "DragonflyCore.h"

#include <atomic>
#include <memory>
#include <vector>

namespace studio {

class DragonflyPlugin : public tracktion::engine::Plugin {
public:
    DragonflyPlugin(tracktion::engine::PluginCreationInfo info, dragonfly::Model model);
    ~DragonflyPlugin() override;

    juce::String getName() const override { return model_.name; }
    juce::String getShortName(int) override { return model_.name; }
    juce::String getSelectableDescription() override { return model_.name; }
    bool takesAudioInput() override { return true; }
    bool producesAudioWhenNoAudioInput() override { return false; }
    // A reverb rings after its input stops, so the graph must keep rendering it.
    bool noTail() override { return false; }
    double getTailLength() const override;
    int getNumOutputChannelsGivenInputs(int n) override { return juce::jmin(n, 2); }

    void initialise(const tracktion::engine::PluginInitialisationInfo&) override;
    void deinitialise() override;
    void reset() override;
    void applyToBuffer(const tracktion::engine::PluginRenderContext&) override;
    void restorePluginStateFromValueTree(const juce::ValueTree&) override;

private:
    const dragonfly::ModelInfo& model_;
    std::unique_ptr<dragonfly::Reverb> dsp_;
    std::vector<tracktion::engine::AutomatableParameter::Ptr> params_;
    std::vector<std::unique_ptr<juce::CachedValue<float>>> values_;
    // What the DSP was last told, so a knob that has not moved costs nothing; NaN forces a resend.
    std::vector<float> sent_;
    // The input, copied: Dragonfly reads its input after it has started writing its output.
    juce::AudioBuffer<float> scratch_;
    int maxBlock_ = 512;
    int decayIndex_ = -1;
    // A stop or a panic on the message thread only raises this; the next block mutes the tail (docs/panic.md).
    std::atomic<bool> resetPending_{false};

    void process(juce::AudioBuffer<float>& dst, int start, int numChans, int n);

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(DragonflyPlugin)
};

#define STUDIO_DRAGONFLY_MODEL(cls, model, label)                                            \
    class cls final : public DragonflyPlugin {                                               \
    public:                                                                                  \
        explicit cls(tracktion::engine::PluginCreationInfo info)                             \
            : DragonflyPlugin(std::move(info), dragonfly::Model::model) {}                   \
        static const char* getPluginName() { return label; }                                 \
        static const char* xmlTypeName;                                                      \
        juce::String getPluginType() override { return xmlTypeName; }                        \
    };

STUDIO_DRAGONFLY_MODEL(DragonflyHallPlugin, Hall, "Dragonfly Hall")
STUDIO_DRAGONFLY_MODEL(DragonflyRoomPlugin, Room, "Dragonfly Room")
STUDIO_DRAGONFLY_MODEL(DragonflyPlatePlugin, Plate, "Dragonfly Plate")
STUDIO_DRAGONFLY_MODEL(DragonflyEarlyPlugin, Early, "Dragonfly Early")

#undef STUDIO_DRAGONFLY_MODEL

}  // namespace studio
