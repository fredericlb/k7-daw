// DragonflyCore.h — Dragonfly Reverb's four models behind a JUCE-free interface: their parameters, presets and DSP.
// A reader would get wrong that a parameter is 0..1: each is in Dragonfly's own unit (%, m, ms, Hz, s), as its panel reads.

#pragma once

#include <cstdint>
#include <memory>
#include <string>
#include <vector>

namespace studio { namespace dragonfly {

enum class Model { Hall, Room, Plate, Early };

struct ParamInfo {
    std::string name;  // Dragonfly's own label, which a module binds by
    std::string id;    // its symbol, the automatable parameter's id
    std::string unit;
    float min = 0.0f, max = 1.0f, def = 0.0f;
    std::vector<std::string> states;  // a discrete parameter's named settings, else empty
};

struct PresetInfo {
    std::string bank;  // empty for a model whose presets are one list
    std::string name;
    std::vector<float> values;  // one per parameter, in the parameters' order
};

class Reverb {
public:
    virtual ~Reverb() = default;
    // Takes effect at the next run(), on the thread that runs it.
    virtual void set(int index, float value) = 0;
    // Two channels in, two out; the buffers must not alias.
    virtual void run(const float* const* in, float* const* out, uint32_t frames) = 0;
    virtual void mute() = 0;
    virtual void setSampleRate(double rate) = 0;
};

struct ModelInfo {
    Model model;
    const char* name;  // what the plugin is called: "Dragonfly Hall"
    std::vector<ParamInfo> params;
    std::vector<PresetInfo> presets;
    std::unique_ptr<Reverb> (*make)(double rate);
};

const ModelInfo& info(Model m);

}}  // namespace studio::dragonfly
