// ModelPrelude.h — what every model's DSP.cpp includes, included once OUTSIDE the namespace that model is compiled in.
// A reader would get wrong that order is free: each guarded header must be seen here first, or it lands inside the namespace.

#pragma once

#include <cstdint>
#include <math.h>

#include "AbstractDSP.hpp"
#include "DistrhoPlugin.hpp"
#include "Param.hpp"
#include "extra/ScopedDenormalDisable.hpp"

#include "DragonflyCore.h"

namespace studio { namespace dragonfly { namespace detail {

// One model's DSP as a Reverb; `DSP` is that model's DragonflyReverbDSP.
template <class DSP>
class ReverbOf final : public Reverb {
public:
    explicit ReverbOf(double rate) : dsp_(rate) {}
    void set(int index, float value) override { dsp_.setParameterValue((uint32_t)index, value); }
    void run(const float* const* in, float* const* out, uint32_t frames) override
    {
        dsp_.run(const_cast<const float**>(in), const_cast<float**>(out), frames);
    }
    void mute() override { dsp_.mute(); }
    void setSampleRate(double rate) override { dsp_.sampleRateChanged(rate); }

private:
    DSP dsp_;
};

// The parameters as a model's PARAMS table lists them, with its defaults beside.
template <size_t N>
std::vector<ParamInfo> paramsOf(const ::Param (&table)[N], const float* defaults)
{
    std::vector<ParamInfo> out;
    for (size_t i = 0; i < N; ++i)
        out.push_back({table[i].name, table[i].symbol, table[i].unit, table[i].range_min,
                       table[i].range_max, defaults[i], {}});
    return out;
}

}}}  // namespace studio::dragonfly::detail
