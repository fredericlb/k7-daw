// KWeighting_test.cpp — BS.1770's reference readings through the engine's K-weighting and its 100 ms blocks.
// What a reader gets wrong: a block's mean square is turned into LUFS here only to check it; the server does that for real.

#include "KWeighting.h"
#include "test_harness.h"

#include <cmath>
#include <vector>

namespace {

using studio::LoudnessBlocks;

double lufs(double power) { return -0.691 + 10.0 * std::log10(power); }

// The mean of the blocks of `seconds` of a sine at `hz` and full scale, in one channel or both.
double sine(double rate, double hz, int chans, double seconds)
{
    LoudnessBlocks b;
    b.prepare(rate);
    const int n = static_cast<int>(rate * seconds);
    std::vector<float> s(static_cast<size_t>(n));
    for (int i = 0; i < n; ++i) s[static_cast<size_t>(i)] = static_cast<float>(std::sin(2.0 * M_PI * hz * i / rate));
    const float* in[2] = {s.data(), s.data()};
    std::vector<float> blocks;
    b.process(in, chans, n, [&](float v) { blocks.push_back(v); });
    // The first block holds the filters' start; the rest are steady.
    double sum = 0;
    for (size_t i = 1; i < blocks.size(); ++i) sum += blocks[i];
    return sum / static_cast<double>(blocks.size() - 1);
}

void a_997_hz_sine_at_full_scale_in_one_channel_reads_minus_3_01() {
    for (double rate : {44100.0, 48000.0, 96000.0}) CHECK(std::abs(lufs(sine(rate, 997, 1, 2.0)) + 3.01) < 0.05);
}

void the_same_sine_in_both_channels_reads_3_db_louder() {
    CHECK(std::abs(lufs(sine(48000, 997, 2, 2.0)) - 0.0) < 0.05);
}

void a_low_rumble_counts_far_less_and_a_high_tone_more() {
    CHECK(lufs(sine(48000, 20, 1, 2.0)) < -15.0);
    CHECK(lufs(sine(48000, 8000, 1, 2.0)) > -0.5);
}

void a_block_is_a_tenth_of_a_second() {
    LoudnessBlocks b;
    b.prepare(48000);
    std::vector<float> s(48000, 0.5f);
    const float* in[1] = {s.data()};
    int count = 0;
    b.process(in, 1, 48000, [&](float) { ++count; });
    CHECK(count == 10);
}

}  // namespace

int main() {
    RUN(a_997_hz_sine_at_full_scale_in_one_channel_reads_minus_3_01);
    RUN(the_same_sine_in_both_channels_reads_3_db_louder);
    RUN(a_low_rumble_counts_far_less_and_a_high_tone_more);
    RUN(a_block_is_a_tenth_of_a_second);
    TEST_MAIN_END();
}
