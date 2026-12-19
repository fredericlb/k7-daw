// Early.cpp — Dragonfly's Early Reflections: its DSP.cpp compiled inside a namespace of its own, and what the core says of it.
// A reader would get wrong that the include below is a header: it is upstream's DSP.cpp, compiled here.

#include "ModelPrelude.h"
#include "freeverb/earlyref.hpp"

namespace studio { namespace dragonfly { namespace early {
#include "dragonfly-early-reflections/DSP.cpp"
}}}  // namespace studio::dragonfly::early

namespace studio { namespace dragonfly { namespace detail {

const ModelInfo& earlyModel()
{
    namespace m = studio::dragonfly::early;
    static const ModelInfo model = [] {
        ModelInfo out{Model::Early, "Dragonfly Early", paramsOf(m::PARAMS, m::DEFAULTS), {},
                      [](double rate) -> std::unique_ptr<Reverb> { return std::make_unique<ReverbOf<m::DragonflyReverbDSP>>(rate); }};
        for (const auto& p : m::programs) out.params[m::paramProgram].states.push_back(p.name);
        return out;
    }();
    return model;
}

}}}  // namespace studio::dragonfly::detail
