#include "DragonflyPlugin.h"

#include <cmath>
#include <limits>

namespace studio {

namespace te = tracktion::engine;

// Renaming one renames the id a module.k7x may name a built-in by — see resolveBuiltInType in EditBuilder.cpp.
const char* DragonflyHallPlugin::xmlTypeName = "studio_dragonfly_hall";
const char* DragonflyRoomPlugin::xmlTypeName = "studio_dragonfly_room";
const char* DragonflyPlatePlugin::xmlTypeName = "studio_dragonfly_plate";
const char* DragonflyEarlyPlugin::xmlTypeName = "studio_dragonfly_early";

namespace {

// A setting picked by name, Plate's algorithm or Early's program: a dropdown rather than a slider.
class StatesParam final : public te::AutomatableParameter {
public:
    StatesParam(const juce::String& id, const juce::String& name, te::AutomatableEditItem& owner,
                juce::NormalisableRange<float> range, juce::StringArray labels)
        : AutomatableParameter(id, name, owner, range), labels_(std::move(labels))
    {
    }
    bool isDiscrete() const override { return true; }
    int getNumberOfStates() const override { return labels_.size(); }
    float getValueForState(int i) const override { return (float)i; }
    int getStateForValue(float v) const override { return juce::jlimit(0, labels_.size() - 1, (int)std::lround(v)); }
    bool hasLabels() const override { return true; }
    juce::String getLabelForValue(float v) const override { return labels_[getStateForValue(v)]; }
    float snapToState(float v) const override { return (float)getStateForValue(v); }
    juce::StringArray getAllLabels() const override { return labels_; }

private:
    juce::StringArray labels_;
};

// Hall's low band decays up to 2.5 times the stated decay; predelay adds at most 0.1 s.
constexpr double tailFactor = 2.5, tailPad = 0.2;
// Early Reflections has no decay: its longest reflection, at the largest size, is well under this.
constexpr double earlyTail = 0.5;

}  // namespace

DragonflyPlugin::DragonflyPlugin(te::PluginCreationInfo info, dragonfly::Model model)
    : Plugin(std::move(info)), model_(dragonfly::info(model))
{
    auto* um = getUndoManager();
    for (const auto& p : model_.params) {
        auto value = std::make_unique<juce::CachedValue<float>>();
        value->referTo(state, juce::Identifier("p_" + juce::String(p.id)), um, p.def);
        juce::NormalisableRange<float> range{p.min, p.max};
        te::AutomatableParameter* param = nullptr;
        if (p.states.empty()) {
            param = addParam(p.id, p.name, range);
        } else {
            juce::StringArray labels;
            for (const auto& s : p.states) labels.add(s);
            range.interval = 1.0f;
            param = new StatesParam(p.id, p.name, *this, range, labels);
            addAutomatableParameter(*param);
        }
        param->attachToCurrentValue(*value);
        if (p.name == "Decay") decayIndex_ = (int)params_.size();
        params_.push_back(param);
        values_.push_back(std::move(value));
    }
    sent_.assign(params_.size(), std::numeric_limits<float>::quiet_NaN());
}

DragonflyPlugin::~DragonflyPlugin()
{
    notifyListenersOfDeletion();
    for (auto& p : params_) p->detachFromCurrentValue();
}

void DragonflyPlugin::restorePluginStateFromValueTree(const juce::ValueTree& v)
{
    for (auto& value : values_)
        if (auto* p = v.getPropertyPointer(value->getPropertyID()))
            *value = static_cast<float>(*p);
        else
            value->resetToDefault();
    for (auto p : getAutomatableParameters()) p->updateFromAttachedValue();
}

double DragonflyPlugin::getTailLength() const
{
    if (decayIndex_ < 0) return earlyTail;
    return params_[(size_t)decayIndex_]->getCurrentValue() * tailFactor + tailPad;
}

void DragonflyPlugin::initialise(const te::PluginInitialisationInfo& info)
{
    const double rate = info.sampleRate > 0.0 ? info.sampleRate : 44100.0;
    maxBlock_ = juce::jmax(1, info.blockSizeSamples);
    // Built and resized HERE, never in applyToBuffer: Dragonfly's DSP allocates its delay lines when made.
    if (dsp_ == nullptr)
        dsp_ = model_.make(rate);
    else
        dsp_->setSampleRate(rate);
    scratch_.setSize(3, maxBlock_, false, true, false);
    std::fill(sent_.begin(), sent_.end(), std::numeric_limits<float>::quiet_NaN());
    reset();
}

void DragonflyPlugin::deinitialise() {}

void DragonflyPlugin::reset()
{
    resetPending_ = true;
}

void DragonflyPlugin::applyToBuffer(const te::PluginRenderContext& ctx)
{
    if (dsp_ == nullptr || ctx.destBuffer == nullptr) return;
    const juce::ScopedNoDenormals noDenormals;
    if (resetPending_.exchange(false)) dsp_->mute();
    for (size_t i = 0; i < params_.size(); ++i) {
        const float v = params_[i]->getCurrentValue();
        if (v != sent_[i]) {
            sent_[i] = v;
            dsp_->set((int)i, v);
        }
    }
    auto& dst = *ctx.destBuffer;
    const int chans = juce::jmin(dst.getNumChannels(), 2);
    if (chans <= 0) return;
    for (int done = 0; done < ctx.bufferNumSamples; done += maxBlock_)
        process(dst, ctx.bufferStartSample + done, chans, juce::jmin(maxBlock_, ctx.bufferNumSamples - done));
}

void DragonflyPlugin::process(juce::AudioBuffer<float>& dst, int start, int numChans, int n)
{
    // A mono input feeds both sides; a mono output takes the left.
    scratch_.copyFrom(0, 0, dst, 0, start, n);
    scratch_.copyFrom(1, 0, dst, numChans > 1 ? 1 : 0, start, n);
    const float* in[2] = {scratch_.getReadPointer(0), scratch_.getReadPointer(1)};
    float* out[2] = {dst.getWritePointer(0, start),
                     numChans > 1 ? dst.getWritePointer(1, start) : scratch_.getWritePointer(2)};
    dsp_->run(in, out, (uint32_t)n);
}

}  // namespace studio
