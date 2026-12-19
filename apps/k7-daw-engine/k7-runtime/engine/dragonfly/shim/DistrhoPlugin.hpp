// DistrhoPlugin.hpp — the one helper of DPF's that Dragonfly's DSP files use, without DPF.
// A reader would get wrong that this hosts anything: the plugin is DragonflyPlugin, in studio_engine.

#pragma once

#include <cmath>
#include <limits>

template <typename T>
static inline bool d_isNotEqual(const T& v1, const T& v2)
{
    return std::abs(v1 - v2) >= std::numeric_limits<T>::epsilon();
}
