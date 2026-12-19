// KWeighting.h — ITU-R BS.1770's K-weighting and its 100 ms blocks of mean square, header-only and JUCE-free.
// What a reader gets wrong: a block is the channels' mean squares SUMMED, not averaged; LUFS are computed elsewhere.

#pragma once

#include <array>
#include <algorithm>
#include <cmath>

namespace studio {

// One biquad in transposed direct form II, in double: the shelf and the high-pass are cascaded.
struct KBiquad {
    double b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
    double z1 = 0, z2 = 0;
    double run(double x)
    {
        const double y = b0 * x + z1;
        z1 = b1 * x - a1 * y + z2;
        z2 = b2 * x - a2 * y;
        return y;
    }
};

// BS.1770's two stages at `rate`, as libebur128 derives them.
inline std::array<KBiquad, 2> kWeighting(double rate)
{
    const double pi = 3.14159265358979323846;
    std::array<KBiquad, 2> out{};
    // Stage one, the head's high shelf: +4 dB above about 1.7 kHz.
    {
        const double f0 = 1681.974450955533, g = 3.999843853973347, q = 0.7071752369554196;
        const double k = std::tan(pi * f0 / rate);
        const double vh = std::pow(10.0, g / 20.0);
        const double vb = std::pow(vh, 0.4996667741545416);
        const double a0 = 1.0 + k / q + k * k;
        out[0] = {(vh + vb * k / q + k * k) / a0, 2.0 * (k * k - vh) / a0, (vh - vb * k / q + k * k) / a0,
                  2.0 * (k * k - 1.0) / a0, (1.0 - k / q + k * k) / a0};
    }
    // Stage two, the RLB high-pass at about 38 Hz.
    {
        const double f0 = 38.13547087602444, q = 0.5003270373238773;
        const double k = std::tan(pi * f0 / rate);
        const double a0 = 1.0 + k / q + k * k;
        out[1] = {1.0, -2.0, 1.0, 2.0 * (k * k - 1.0) / a0, (1.0 - k / q + k * k) / a0};
    }
    return out;
}

// Up to two channels K-weighted and cut into 100 ms blocks, each handed to `emit` as its summed mean square.
class LoudnessBlocks {
public:
    static constexpr int kChannels = 2;

    void prepare(double rate)
    {
        const double r = rate > 0 ? rate : 48000.0;
        for (auto& f : filters_) f = kWeighting(r);
        blockFrames_ = std::max(1, static_cast<int>(std::lround(r * 0.1)));
        filled_ = 0;
        sum_ = 0.0;
    }

    template <typename Emit>
    void process(const float* const* in, int chans, int frames, Emit&& emit)
    {
        chans = std::min(chans, kChannels);
        for (int i = 0; i < frames; ++i) {
            for (int c = 0; c < chans; ++c) {
                auto& f = filters_[static_cast<size_t>(c)];
                const double y = f[1].run(f[0].run(in[c][i]));
                sum_ += y * y;
            }
            if (++filled_ == blockFrames_) {
                emit(static_cast<float>(sum_ / blockFrames_));
                filled_ = 0;
                sum_ = 0.0;
            }
        }
    }

private:
    std::array<std::array<KBiquad, 2>, kChannels> filters_{};
    int blockFrames_ = 4800;
    int filled_ = 0;
    double sum_ = 0.0;
};

}  // namespace studio
