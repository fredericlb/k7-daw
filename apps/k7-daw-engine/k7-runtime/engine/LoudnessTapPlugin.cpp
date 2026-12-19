#include "LoudnessTapPlugin.h"

namespace studio {

const char* LoudnessTapPlugin::xmlTypeName = "loudnessTap";

juce::ValueTree LoudnessTapPlugin::create()
{
    juce::ValueTree v(tracktion::engine::IDs::PLUGIN);
    v.setProperty(tracktion::engine::IDs::type, xmlTypeName, nullptr);
    return v;
}

void LoudnessTapPlugin::initialise(const tracktion::engine::PluginInitialisationInfo& info)
{
    blocks_.prepare(info.sampleRate);
}

void LoudnessTapPlugin::applyToBuffer(const tracktion::engine::PluginRenderContext& ctx)
{
    auto* ring = ring_.load(std::memory_order_relaxed);
    if (ring == nullptr || !ctx.destBuffer) return;
    const int chans = juce::jmin(ctx.destBuffer->getNumChannels(), LoudnessBlocks::kChannels);
    if (chans <= 0) return;
    const float* in[LoudnessBlocks::kChannels] = {};
    for (int c = 0; c < chans; ++c) in[c] = ctx.destBuffer->getReadPointer(c, ctx.bufferStartSample);
    // A full ring drops the block, since the timer drains twenty times a second.
    blocks_.process(in, chans, ctx.bufferNumSamples, [ring](float v) { ring->push(v); });
}

}  // namespace studio
