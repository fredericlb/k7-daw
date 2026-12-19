// Plate.cpp — Dragonfly's Plate reverb: its DSP.cpp compiled inside a namespace of its own, and what the core says of it.
// A reader would get wrong that the include below is a header: it is upstream's DSP.cpp, compiled here.

#include "ModelPrelude.h"
#include "freeverb/nrev.hpp"
#include "freeverb/nrevb.hpp"
#include "freeverb/strev.hpp"

namespace studio { namespace dragonfly { namespace plate {
#include "dragonfly-plate-reverb/DSP.cpp"
}}}  // namespace studio::dragonfly::plate

namespace studio { namespace dragonfly { namespace detail {

const ModelInfo& plateModel()
{
    namespace m = studio::dragonfly::plate;
    static const ModelInfo model = [] {
        ModelInfo out{Model::Plate, "Dragonfly Plate", paramsOf(m::PARAMS, m::presets[m::DEFAULT_PRESET].params), {},
                      [](double rate) -> std::unique_ptr<Reverb> { return std::make_unique<ReverbOf<m::DragonflyReverbDSP>>(rate); }};
        out.params[m::paramAlgorithm].states.assign(std::begin(m::algorithmNames), std::end(m::algorithmNames));
        for (const auto& preset : m::presets)
            out.presets.push_back({"", preset.name, {std::begin(preset.params), std::end(preset.params)}});
        return out;
    }();
    return model;
}

}}}  // namespace studio::dragonfly::detail
