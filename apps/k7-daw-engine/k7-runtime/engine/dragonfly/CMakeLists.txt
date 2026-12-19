# studio_dragonfly — Dragonfly Reverb's four DSPs behind a JUCE-free core, for DragonflyPlugin.
#
# Its own library because every model's DSP.cpp declares the same `DragonflyReverbDSP` and its own
# `Parameters` enum: each is compiled inside a namespace of its own (Hall.cpp, Room.cpp…), with the
# few DPF headers it includes replaced by shim/. docs/dragonflyPlugin.md.

set(DF "${dragonfly_SOURCE_DIR}")

add_library(studio_dragonfly STATIC
    DragonflyCore.cpp
    Hall.cpp
    Room.cpp
    Plate.cpp
    Early.cpp

    # The Freeverb3 files the four DSPs use: upstream's plugin Makefiles list exactly these.
    ${DF}/common/freeverb/allpass.cpp
    ${DF}/common/freeverb/biquad.cpp
    ${DF}/common/freeverb/comb.cpp
    ${DF}/common/freeverb/delay.cpp
    ${DF}/common/freeverb/delayline.cpp
    ${DF}/common/freeverb/earlyref.cpp
    ${DF}/common/freeverb/efilter.cpp
    ${DF}/common/freeverb/nrev.cpp
    ${DF}/common/freeverb/nrevb.cpp
    ${DF}/common/freeverb/progenitor.cpp
    ${DF}/common/freeverb/progenitor2.cpp
    ${DF}/common/freeverb/revbase.cpp
    ${DF}/common/freeverb/slot.cpp
    ${DF}/common/freeverb/strev.cpp
    ${DF}/common/freeverb/utils.cpp
    ${DF}/common/freeverb/zrev.cpp
    ${DF}/common/freeverb/zrev2.cpp)

target_include_directories(studio_dragonfly PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})
# shim/ first, so `DistrhoPlugin.hpp` is ours; common/ for `Param.hpp` and `freeverb/…`; plugins/ for each DSP.cpp.
target_include_directories(studio_dragonfly PRIVATE ${CMAKE_CURRENT_SOURCE_DIR}/shim ${DF}/common ${DF}/plugins)
target_compile_definitions(studio_dragonfly PRIVATE LIBFV3_FLOAT)
# Third-party code compiled as upstream compiles it; its warnings are not ours to fix.
target_compile_options(studio_dragonfly PRIVATE
    $<$<CXX_COMPILER_ID:MSVC>:/W0>
    $<$<NOT:$<CXX_COMPILER_ID:MSVC>>:-w>)
# Freeverb3 declares `throw(std::bad_alloc)`, which C++17 refuses: the library is C++14, the code around it written to match.
set_target_properties(studio_dragonfly PROPERTIES CXX_STANDARD 14 CXX_STANDARD_REQUIRED ON)
