// Hall.cpp — Dragonfly's Hall reverb: its DSP.cpp compiled inside a namespace of its own, and what the core says of it.
// A reader would get wrong that the include below is a header: it is upstream's DSP.cpp, compiled here.

#include "ModelPrelude.h"
#include "freeverb/earlyref.hpp"
#include "freeverb/zrev2.hpp"

namespace studio { namespace dragonfly { namespace hall {
#include "dragonfly-hall-reverb/DSP.cpp"
}}}  // namespace studio::dragonfly::hall

namespace studio { namespace dragonfly { namespace detail {

const ModelInfo& hallModel()
{
    namespace m = studio::dragonfly::hall;
    static const ModelInfo model = [] {
        ModelInfo out{Model::Hall, "Dragonfly Hall", paramsOf(m::PARAMS, m::banks[m::DEFAULT_BANK].presets[m::DEFAULT_PRESET].params), {},
                      [](double rate) -> std::unique_ptr<Reverb> { return std::make_unique<ReverbOf<m::DragonflyReverbDSP>>(rate); }};
        for (const auto& bank : m::banks)
            for (const auto& preset : bank.presets)
                out.presets.push_back({bank.name, preset.name, {std::begin(preset.params), std::end(preset.params)}});
        return out;
    }();
    return model;
}

}}}  // namespace studio::dragonfly::detail
