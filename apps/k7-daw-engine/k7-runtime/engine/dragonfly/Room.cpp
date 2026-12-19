// Room.cpp — Dragonfly's Room reverb: its DSP.cpp compiled inside a namespace of its own, and what the core says of it.
// A reader would get wrong that the include below is a header: it is upstream's DSP.cpp, compiled here.

#include "ModelPrelude.h"
#include "freeverb/earlyref.hpp"
#include "freeverb/progenitor2.hpp"

namespace studio { namespace dragonfly { namespace room {
#include "dragonfly-room-reverb/DSP.cpp"
}}}  // namespace studio::dragonfly::room

namespace studio { namespace dragonfly { namespace detail {

const ModelInfo& roomModel()
{
    namespace m = studio::dragonfly::room;
    static const ModelInfo model = [] {
        ModelInfo out{Model::Room, "Dragonfly Room", paramsOf(m::PARAMS, m::banks[m::DEFAULT_BANK].presets[m::DEFAULT_PRESET].params), {},
                      [](double rate) -> std::unique_ptr<Reverb> { return std::make_unique<ReverbOf<m::DragonflyReverbDSP>>(rate); }};
        for (const auto& bank : m::banks)
            for (const auto& preset : bank.presets)
                out.presets.push_back({bank.name, preset.name, {std::begin(preset.params), std::end(preset.params)}});
        return out;
    }();
    return model;
}

}}}  // namespace studio::dragonfly::detail
