// SlotSession.cpp — the slot's footswitch on EngineHost: a press switches the chain's own plugins off on the live
// edit, the next switches them back on; the document, the baseline and the server's diff are not touched.
// What reads wrong: a press is an OVERLAY like liveMix, so every slot apply ends by engaging again from `current`.

#include "EngineHost.h"

#include "EngineTypes.h"
#include "EngineHostImpl.h"

#include <iostream>

namespace studio {

namespace {

// What the document says of a plugin's bypass: true when it holds none by that id.
bool docEnabled(const ProjectDoc& doc, const std::string& id) {
    for (const auto& t : doc.tracks)
        for (const auto& p : t.plugins)
            if (p.id == id) return p.enabled;
    for (const auto& p : doc.masterPlugins)
        if (p.id == id) return p.enabled;
    return true;
}

}  // namespace

// The footswitch's plugins on the live slot edit, off when bypassed and as the document says otherwise.
void EngineHost::heardSlotChain() {
    auto& i = *impl_;
    auto* s = i.find(kSlotSession);
    if (s == nullptr || s->edit == nullptr) return;
    for (const auto& id : i.slotFootswitch.plugins) {
        const auto it = s->pluginsById.find(id);
        if (it != s->pluginsById.end() && it->second != nullptr)
            it->second->setEnabled(!i.slotBypassed && docEnabled(s->current, id));
    }
}

void EngineHost::pressSlotFootswitch() {
    auto& i = *impl_;
    const auto* s = i.find(kSlotSession);
    // A press after a project took the engine over: nothing of the slot is left to bypass.
    if (s == nullptr || s->edit == nullptr) return;
    i.slotBypassed = !i.slotBypassed;
    heardSlotChain();
    std::cerr << "[slot] footswitch: chain " << (i.slotBypassed ? "bypassed" : "engaged") << "\n";
}

bool EngineHost::pluginEnabled(const std::string& session, const std::string& id) const {
    const auto* s = impl_->find(session);
    if (s == nullptr) return false;
    const auto it = s->pluginsById.find(id);
    return it != s->pluginsById.end() && it->second != nullptr && it->second->isEnabled();
}

void EngineHost::setSlotFootswitch(SlotFootswitch fs) {
    auto& i = *impl_;
    i.slotFootswitch = std::move(fs);
    // A new document starts engaged, whatever the pedal last did.
    i.slotBypassed = false;
    heardSlotChain();
    if (!i.slotFootswitch.bound()) {
        i.slotMidi.bind(-1, {});
        return;
    }
    i.slotMidi.bind(i.slotFootswitch.cc, [this] { post([this] { pressSlotFootswitch(); }); });
}

}  // namespace studio
