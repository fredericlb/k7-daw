// DragonflyCore.cpp — the four models, found by name.
// A reader would get wrong that a model is built here: each lives in its own file, under its own namespace.

#include "DragonflyCore.h"

namespace studio { namespace dragonfly {

namespace detail {
const ModelInfo& hallModel();
const ModelInfo& roomModel();
const ModelInfo& plateModel();
const ModelInfo& earlyModel();
}  // namespace detail

const ModelInfo& info(Model m)
{
    switch (m) {
        case Model::Hall: return detail::hallModel();
        case Model::Room: return detail::roomModel();
        case Model::Plate: return detail::plateModel();
        case Model::Early: break;
    }
    return detail::earlyModel();
}

}}  // namespace studio::dragonfly
