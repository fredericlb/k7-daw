#include "EngineHost.h"
#include <stdexcept>

#include "MasterGainPlugin.h"

#include "EngineTypes.h"       // Tracktion/JUCE + the te/tt/fs aliases
#include "EngineHostImpl.h"    // struct EngineHost::Impl (the PImpl state)
#include "PluginParams.h"      // namedParams / allParams / applyPluginParams / paramsJson / …
#include "PluginScan.h"        // cachedPluginInfos / invalidatePluginInfoMemo
#include "EditBuilder.h"       // populateEdit / trackById / addPlugin / applyTrackParams / …
#include "AudioInputs.h"       // findWaveInput / monitorModeOf / findTrackInput
#include "NamPlugin.h"          // the neural amp modeller (a .nam model as a plugin)
#include "BroadcastTapPlugin.h" // the transparent tap plugin for network broadcast
#include "LoudnessTapPlugin.h"  // the master's K-weighting tap
#include "WaveformTapPlugin.h" // the transparent tap plugin for waveform display
#include "RecorderPlugin.h"    // a removed recorder lets go of its ring
#include "TurntablePlugin.h"   // the platter, which carries a clock of its own
#include "HeldMemory.h"        // what one of our plugins says it holds
#include "MixBlend.h"          // a module's @mix pair: placed past, removed with
#include "SeekRelease.h"       // a seek while playing ends the notes and the tails
#include "ProcessMemory.h"     // the process's own memory, for the header
#include "Warnings.h"          // WarningScope — which project an apply's warnings belong to
#include "MessagePump.h"       // pumpMessages — the loop run() spins, where one may be spun
#include "SilentOutput.h"      // the e2e beds' silent speakers

#include <algorithm>
#include <atomic>
#include <cstdlib>
#include <limits>
#include <optional>
#include <iostream>
#include <map>
#include <utility>
#include <vector>

namespace studio {

// API NOTE — pinned to Tracktion Engine v3.2.0 (CMakeLists.txt): model types are tracktion::engine (te), the time types (TimePosition/TimeRange/BeatPosition) tracktion (tt).

EngineHost::EngineHost() : impl_(std::make_unique<Impl>()) {
    // The audio device is deliberately NOT opened here — see openAudioDevice(), so main() binds the WebSocket port first.

    // Our built-ins plus the two Tracktion ships unregistered, shared with the offline paths, which need the same set — see registerBuiltInPlugins.
    registerBuiltInPlugins(impl_->engine);
}

namespace {
// How long a live mute or solo waits for the document that writes it, past which it is a click the verb refused.
constexpr double kLiveMixStaleMs = 10000.0;

// `doc` as it is heard: the live mutes and solos its document has not caught up with yet.
ProjectDoc heardOf(const ProjectDoc& doc, const std::map<std::string, Session::LiveMix>& live) {
    ProjectDoc heard = doc;
    for (auto& t : heard.tracks)
        if (auto it = live.find(t.id); it != live.end()) {
            if (it->second.mute) t.mute = *it->second.mute;
            if (it->second.solo) t.solo = *it->second.solo;
        }
    return heard;
}

// A document arrived: what it now says, and what waited too long, stops being held over it.
void settleLiveMix(Session& s, const ProjectDoc& doc) {
    const double now = juce::Time::getMillisecondCounterHiRes();
    for (auto it = s.liveMix.begin(); it != s.liveMix.end();) {
        const auto t = std::find_if(doc.tracks.begin(), doc.tracks.end(), [&](const TrackDoc& d) { return d.id == it->first; });
        const bool agrees = t != doc.tracks.end() && (!it->second.mute || *it->second.mute == t->mute) &&
                            (!it->second.solo || *it->second.solo == t->solo);
        if (agrees || now - it->second.at > kLiveMixStaleMs) it = s.liveMix.erase(it);
        else ++it;
    }
}
}  // namespace

const ProjectDoc& EngineHost::current(const std::string& session) const {
    // A session nobody has sent a project to holds the empty doc — asking about one must not make it.
    static const ProjectDoc kEmpty{};
    auto* s = impl_->find(session);
    return s ? s->current : kEmpty;
}

std::uint64_t EngineHost::projectEpoch(const std::string& session) const {
    auto* s = impl_->find(session);
    return s ? s->epoch : 0;
}

namespace {

// How often the MIDI devices are looked at for one plugged or unplugged: Tracktion's own default interval.
constexpr int kMidiScanMs = 4000;

// The keyboards are the BROWSER's to read; on Windows a MIDI input open here is closed to it (docs/audioDevice.md).
void closePhysicalMidiInputs(te::DeviceManager& dm) {
    for (const auto& in : dm.getMidiInDevices())
        if (in && in->isEnabled() && dynamic_cast<te::PhysicalMidiInputDevice*>(in.get()) != nullptr)
            in->setEnabled(false);
}

// The rescan Tracktion would run on its own timer, run only when `quiet` says nothing is playing;
// and after every list it applies, the physical MIDI inputs are let go of, a new keyboard included.
class MidiScanTimer : public juce::Timer, private juce::ChangeListener {
public:
    MidiScanTimer(te::DeviceManager& dm, std::function<bool()> quiet) : dm_(dm), quiet_(std::move(quiet)) {
        dm_.addChangeListener(this);
        closePhysicalMidiInputs(dm_);
    }
    ~MidiScanTimer() override { dm_.removeChangeListener(this); }
    void timerCallback() override {
        if (quiet_()) dm_.rescanMidiDeviceList();
    }

private:
    void changeListenerCallback(juce::ChangeBroadcaster*) override { closePhysicalMidiInputs(dm_); }
    te::DeviceManager& dm_;
    std::function<bool()> quiet_;
};

}  // namespace

void EngineHost::openAudioDevice() {
    // Open the interface once, INPUTS included — with none open the callback delivers no input samples and every input meters -100 for ever. docs/engineHost.md.
    auto& dm = impl_->engine.getDeviceManager();
    // 512 is Tracktion's own default, and means "as many channels as the device has" — asked of the OUTPUTS too, since a cue bus leaves by a second pair (docs/cueOutput.md).
    int inputs = 512;
#if JUCE_IOS || JUCE_ANDROID
    // Inputs without the microphone granted fail the whole device, output too, so the app says whether it may yet (docs/ios.md, docs/android.md).
    if (const char* allowed = std::getenv("STUDIO_ENGINE_INPUTS"); allowed && std::string(allowed) == "0") inputs = 0;
#endif
    // A test bed asks for silence on the speakers alone; the stage runs last, after every meter and tap.
    if (auto silent = silentOutputIfAsked()) {
        dm.setGlobalOutputAudioProcessor(std::move(silent));
        std::cerr << "[device] silent: STUDIO_ENGINE_SILENT=1, the speakers hear nothing\n";
    }
    dm.initialise(inputs, 512);
    // initialise() replays Tracktion's saved setup, which may record from another device than it plays through.
    if (keepInputsOnOutputDevice(dm.deviceManager)) dm.rescanWaveDeviceList();
    // …and it may play through nothing at all — a blanked output stays saved — which is a silent engine rather than a choice.
    if (openDefaultOutputIfNone(dm.deviceManager)) dm.rescanWaveDeviceList();
    // …then onto the buffer this engine asks for, which decides its quality band; after initialise, because there is no device to ask before it.
    applyPreferredBufferSize(dm.deviceManager);
    publishAudioTiming();   // what whoami answers with, from now on — see AudioDevices.cpp
    // A MIDI rescan restarts every Edit's playback, so it waits for silence (docs/audioDevice.md).
    dm.setMidiDeviceScanIntervalSeconds(0);
    impl_->midiScanTimer = std::make_unique<MidiScanTimer>(dm, [this] {
        for (const auto& id : impl_->ids())
            if (isPlaying(id)) return false;
        return true;
    });
    impl_->midiScanTimer->startTimer(kMidiScanMs);
    if (auto* dev = dm.deviceManager.getCurrentAudioDevice())
        std::cerr << "[device] '" << dev->getName() << "' open: "
                  << dev->getActiveInputChannels().countNumberOfSetBits() << " in, "
                  << dev->getActiveOutputChannels().countNumberOfSetBits() << " out\n";
}

EngineHost::~EngineHost() {
    if (impl_) {
        // The hang watch first: a teardown that takes its time is not a hang, and its readers die below.
        impl_->hangWatchdog.stop();
        // The tuner next: a live audio callback must stop being called before anything it reads through goes away.
        if (impl_->tunerAttached)
            impl_->engine.getDeviceManager().deviceManager.removeAudioCallback(&impl_->tuner);
        // EVERY session, the destructor being nobody's in particular: the teardown an apply does before its Edit dies, since ~Edit calls the record listener it would otherwise outlive.
        for (const auto& id : impl_->ids()) {
            enableBroadcast(id, false);
            teardownProjectState(id);
        }
        impl_->detachInputClients();   // and input clients before the devices (their measurers) do
    }
}

void EngineHost::teardownProjectState(const std::string& session) {
    // Close plugin editors and drop plugin refs BEFORE the old edit is destroyed: the windows own editors pointing at those plugins.
    impl_->session(session).pluginWindows.clear();
    impl_->session(session).pluginsById.clear();
    impl_->session(session).presetSaveById.clear();
    impl_->session(session).lastSavedState.clear();
    impl_->session(session).paramProbes.clear();   // they live in the old edit's plugin cache
    impl_->session(session).detachLevelMeters();   // unregister clients before their measurers die
    impl_->session(session).waveformPlugins.clear();  // release taps before the edit dies
    // The broadcast PLUGIN goes with them; the ring and `broadcastWanted` stay, so buildLevelMeters re-taps the new edit and a listener survives an apply.
    impl_->session(session).broadcastPlugin = nullptr;
    // The transport dies with the edit, so drop the listener while there is still something to drop it from.
    if (impl_->session(session).recordListener)
        if (auto* tc = impl_->transport(session))
            tc->removeListener(impl_->session(session).recordListener.get());
    impl_->session(session).pendingTakes.clear();
    impl_->session(session).punchMuted.clear();   // they belong to the old edit, and must not outlive it
    // Keep the WATCHES — interest in an id outlives the plugin behind it — but drop their baselines, or a parameter that came back different would be diffed away.
    for (auto& [id, lastSent] : impl_->session(session).watchedParams)
        lastSent.clear();
}

void EngineHost::reset(const std::string& session) {
    if (impl_->find(session) == nullptr) return;   // nothing held, and flushing must not create the session it names
    stop(session);                    // halt the transport before the graph under it goes away
    teardownProjectState(session);
    impl_->session(session).edit.reset();       // destroys the playback context and every plugin in it
    impl_->session(session).current = ProjectDoc{};   // empty baseline → the next apply() is a full build
    impl_->session(session).epoch = nextProjectEpoch();   // …and a baseline kept by the server is told it is stale
    impl_->session(session).liveMix.clear();   // the clicks were about the song that went
    impl_->session(session).baseDir.clear();
    clearStandingWarnings(session);   // the plugins they were about went with the edit
    std::cerr << "[reset] project state flushed\n";
}

void EngineHost::applyFull(const std::string& session, const ProjectDoc& doc, const std::string& baseDir) {
    // Building a graph is where nearly every warning comes from, so name the project they are about for as long as the build runs.
    WarningScope ws{session};
    // Every plugin is made again, so the last build's complaints go and this one's are kept for a late client (docs/sessions.md).
    BuildScope build{session, true};
    impl_->session(session).lastTouchedMs = juce::Time::getMillisecondCounterHiRes();
    // The transport of the edit about to go: a rebuild must not send the playhead home (docs/engineHost.md).
    struct HeldTransport { tt::TimePosition at; tt::TimeRange loop; bool looping; bool playing; };
    std::optional<HeldTransport> held;
    // The SAME project only: another one opened in this session starts from its top.
    const bool sameProject = impl_->session(session).edit && impl_->session(session).baseDir == baseDir;
    if (auto* old = sameProject ? impl_->transport(session) : nullptr)
        held = HeldTransport{old->getPosition(), old->getLoopRange(), (bool)old->looping,
                             old->isPlaying() && !old->isRecording()};
    teardownProjectState(session);
    // Cleared only at the end: a build that throws or finds no edit leaves a baseline no diff may trust.
    impl_->session(session).halfBuilt = true;
    invalidatePluginInfoMemo();   // reload the scan cache once per apply, then memoise it across this apply's per-plugin lookups

    // Time the phases the first play waits on — the edit graph, every plugin, the playback context — printed once per apply, so a slow start shows in the log.
    const double t0 = juce::Time::getMillisecondCounterHiRes();
    impl_->session(session).edit = te::Edit::createSingleTrackEdit(impl_->engine);
    auto* edit = impl_->session(session).edit.get();
    auto* tc = impl_->transport(session);
    if (edit == nullptr || tc == nullptr) {   // every other transport call in this file guards; this one did not
        studio::warn("could not create an edit for this project");
        // A throw, not a return: an apply that built nothing must not answer success, or the server adopts a baseline the engine never reached.
        throw std::runtime_error("could not create an edit for this project");
    }
    const double t1 = juce::Time::getMillisecondCounterHiRes();
    populateEdit(impl_->engine, *edit, doc, baseDir, &impl_->session(session).pluginsById, &impl_->session(session).presetSaveById);
    const double t2 = juce::Time::getMillisecondCounterHiRes();
    buildLevelMeters(session);           // append a metering plugin + client to each track
    // …and point every recorder node back at the ring the SESSION owns, so a take in progress
    // survives the rebuild that just replaced the plugin writing it (docs/recorder.md).
    attachRecorderTaps(session);
    // A fresh Edit starts with no click, so re-assert the metronome flag, or every apply would silence it.
    applyMetronome(session);
    const double t3 = juce::Time::getMillisecondCounterHiRes();

    // EVERY graph-invalidating call is above this line: allocate the context first and the graph builds twice, the second build being the freeze. docs/audit-stabilite.md.
    tc->ensureContextAllocated();
    const double t4 = juce::Time::getMillisecondCounterHiRes();

    impl_->session(session).current = doc;
    impl_->session(session).halfBuilt = false;
    // A rebuild resolved mute from `doc` alone; the clicks it has not caught up with are heard over it again.
    settleLiveMix(impl_->session(session), doc);
    if (!impl_->session(session).liveMix.empty())
        applySoloMute(*impl_->session(session).edit, heardOf(doc, impl_->session(session).liveMix));
    // The song's output level, on the gain buildLevelMeters just put on the master list; here rather than there, because HERE is where `doc` is the truth.
    if (auto* mg = dynamic_cast<studio::MasterGainPlugin*>(
            impl_->session(session).masterGain.get()))
        mg->setGainDb(doc.masterVolume);
    impl_->session(session).baseDir = baseDir;
    // Live inputs need the context ensureContextAllocated() just made, and map ids through `current`.
    applyAllTrackInputs(session, doc);
    // …and the tracks that leave by a pair of their own, which a rebuild has just put back on the mixer's sum.
    applyAllTrackOutputs(session, doc);

    // Re-attach the record listener to this edit's transport — the previous edit's went with its listener list. Defined in Recording.cpp.
    attachRecordListener(session);

    // Drain whatever the input pass still queued HERE, where it is timed and before anyone is told the project is ready — not on Edit's 1 ms timer.
    const double t5 = juce::Time::getMillisecondCounterHiRes();
    edit->dispatchPendingUpdatesSynchronously();
    const double t6 = juce::Time::getMillisecondCounterHiRes();

    // …and the transport put back where it was: the loop, the playhead, and plain playback; a take is not resumed.
    if (held) {
        tc->setLoopRange(held->loop);
        tc->looping = held->looping;
        tc->setPosition(held->at);
        if (held->playing) tc->play(false);
    }

    std::cerr << "[applyFull] createEdit=" << (t1 - t0) << "ms populate=" << (t2 - t1)
              << "ms meters+click=" << (t3 - t2) << "ms ensureContext=" << (t4 - t3)
              << "ms inputs=" << (t5 - t4) << "ms settle=" << (t6 - t5)
              << "ms total=" << (t6 - t0) << "ms plugins=" << impl_->session(session).pluginsById.size() << "\n";
}

// Append a post-fader LevelMeterPlugin to every audio track and attach the VU client; called after a full rebuild, the incremental path leaving meters alone.
namespace {
// One lane's output meter, appended LAST so it meters the final output, and its client at the same index as the lane.
void appendLevelMeter(Session& s, te::AudioTrack& track) {
    auto meter = s.edit->getPluginCache().createNewPlugin(te::LevelMeterPlugin::xmlTypeName, {});
    auto* lm = dynamic_cast<te::LevelMeterPlugin*>(meter.get());
    if (lm == nullptr) return;
    track.pluginList.insertPlugin(meter, -1, nullptr);   // -1 == append
    auto client = std::make_unique<te::LevelMeasurer::Client>();
    lm->measurer.addClient(*client);
    s.levelMeters.push_back(meter);
    s.levelClients.push_back(std::move(client));
}

// The console buss's plugin id, the compiler's CONSOLE_ID with nothing after it (apps/k7-daw-wasm/song/docs/console.md).
constexpr const char* kConsoleBussId = "@console:";

// A meter inserted just before the console's buss, with its reader; nothing when the project runs no console.
void attachConsoleMeter(Session& s) {
    const auto it = s.pluginsById.find(kConsoleBussId);
    if (it == s.pluginsById.end() || it->second == nullptr || !s.edit) return;
    auto& list = s.edit->getMasterPluginList();
    const int at = list.indexOf(it->second.get());
    if (at < 0) return;
    auto meter = s.edit->getPluginCache().createNewPlugin(te::LevelMeterPlugin::xmlTypeName, {});
    auto* lm = dynamic_cast<te::LevelMeterPlugin*>(meter.get());
    if (lm == nullptr) return;
    list.insertPlugin(meter, at, nullptr);
    s.consoleClient = std::make_unique<te::LevelMeasurer::Client>();
    lm->measurer.addClient(*s.consoleClient);
    s.consoleMeter = meter;
}

// The loudness tap appended to the master list, pointed at its session's ring before an audio callback can reach it.
void attachLoudnessTap(Session& s) {
    auto tap = s.edit->getPluginCache().createNewPlugin(studio::LoudnessTapPlugin::xmlTypeName, {});
    auto* lt = dynamic_cast<studio::LoudnessTapPlugin*>(tap.get());
    if (lt == nullptr) return;
    lt->setRing(&s.loudnessRing);
    s.edit->getMasterPluginList().insertPlugin(tap, -1, nullptr);
    s.loudnessTap = tap;
}

// The hidden preview lane, gone: it sits LAST, and a lane added after it would take a document index it holds (apps/k7-daw-backend/packages/k7-runtime-server/docs/diff.md).
void removePreviewLane(te::Edit& edit);
}  // namespace

void EngineHost::buildLevelMeters(const std::string& session) {
    impl_->session(session).detachLevelMeters();
    if (!impl_->session(session).edit) return;
    for (auto* track : te::getAudioTracks(*impl_->session(session).edit))
        appendLevelMeter(impl_->session(session), *track);

    /** The song's OUTPUT LEVEL — the OUT node's `Volume`, FOUND rather than made, since populateEdit put it there; everything below goes on AFTER it. docs/engineHost.md. */
    impl_->session(session).masterGain = studio::masterGainOf(*impl_->session(session).edit);

    // …and one meter on the master list after that gain: an output DEVICE carries no measurer in Tracktion, so this plugin is the only place the level can be read.
    auto master = impl_->session(session).edit->getPluginCache().createNewPlugin(te::LevelMeterPlugin::xmlTypeName, {});
    if (auto* lm = dynamic_cast<te::LevelMeterPlugin*>(master.get())) {
        impl_->session(session).edit->getMasterPluginList().insertPlugin(master, -1, nullptr);
        impl_->session(session).masterClient = std::make_unique<te::LevelMeasurer::Client>();
        lm->measurer.addClient(*impl_->session(session).masterClient);
        // …and the state frame's own, so the two readers do not clear each other. See EngineHostImpl.
        impl_->session(session).masterStateClient = std::make_unique<te::LevelMeasurer::Client>();
        lm->measurer.addClient(*impl_->session(session).masterStateClient);
        impl_->session(session).masterMeter = master;
    }

    // …and one BEFORE the console's buss, whose input clips at full scale while the output meter reads it after the fader (docs/engineHost.md).
    attachConsoleMeter(impl_->session(session));

    // …and the loudness tap after the output gain, before the broadcast tap that may silence the block (docs/loudness.md).
    attachLoudnessTap(impl_->session(session));

    // The broadcast tap goes back on the same list: a rebuild drops every plugin, so the WISH is what survives — without this, saving a file silences every listener.
    if (impl_->session(session).broadcastWanted) {
        impl_->session(session).broadcastPlugin = nullptr;
        enableBroadcast(session, true);
    }
    // …and the module taps a screen asked for, for the same reason: a rebuild must not leave a screen on "no audio".
    reassertWaveformTaps(session);
}

float EngineHost::masterLevelDb(const std::string& session) const {
    auto* s = impl_->find(session);
    if (s == nullptr || !s->masterClient) return -100.0f;
    auto& client = *s->masterClient;
    const float l = client.getAndClearAudioLevel(0).dB;
    const float r = client.getAndClearAudioLevel(1).dB;
    return std::max(l, r);
}

/** The master output as the 20 Hz frame reports it, on its own client so `io-levels` is not emptied; the overload is DEDUCED from a peak that latches. docs/engineHost.md. */
EngineHost::MasterLevel EngineHost::masterState(const std::string& session) const {
    auto* s = impl_->find(session);
    if (s == nullptr || !s->masterStateClient) return {-100.0f, false};
    auto& client = *s->masterStateClient;
    // Both read unconditionally: reading CLEARS, so skipping one would carry its peak into the next frame and report a clip a window late.
    const float l = client.getAndClearAudioLevel(0).dB;
    const float r = client.getAndClearAudioLevel(1).dB;
    const float peak = std::max(l, r);
    // 0 dB, which is Tracktion's own threshold: processBuffer overloads a channel above 0.999.
    bool console = false;
    if (s->consoleClient) {
        const float cl = s->consoleClient->getAndClearAudioLevel(0).dB;
        const float cr = s->consoleClient->getAndClearAudioLevel(1).dB;
        console = std::max(cl, cr) > 0.0f;
    }
    return {peak, peak > 0.0f, console};
}

// Drop the clip a ClipDoc names, by the PLACEMENT id `clipNameFor` spells (docs/clipIdentity.md); iterating a COPY, since removeFromParent() mutates the live list.
static void removeClipFor(te::AudioTrack& t, const ClipDoc& c) {
    const juce::String name = juce::String(clipNameFor(c));
    auto clips = t.getClips();
    for (auto* clip : clips)
        if (clip != nullptr && clip->getName() == name) {
            clip->removeFromParent();
            break;
        }
}

void EngineHost::apply(const std::string& session, ProjectDoc target, const ChangeList& changes, const std::string& baseDir) {
    WarningScope ws{session};   // same reason as applyFull, for the incremental path
    BuildScope build{session, false};   // …adding to the standing warnings rather than replacing them
    impl_->session(session).lastTouchedMs = juce::Time::getMillisecondCounterHiRes();
    const ProjectDiff& d = changes.changes;
    // The diff's own complaint (a key two entries share) is said here, so it stands with the build's.
    for (const auto& w : changes.warnings) warn(w);

    // No live edit yet, or a change the incremental path can't handle: rebuild.
    if (!impl_->session(session).edit || impl_->session(session).halfBuilt || changes.fullRebuild) {
        applyFull(session, target, baseDir);   // sets impl_->session(session).current = target
        return;
    }

    auto& engine = impl_->engine;
    auto& edit = *impl_->session(session).edit;
    impl_->session(session).baseDir = baseDir;

    // Tracks ADDED at the end get their lanes first, in DOCUMENT order — the diff lists changes by id, and two lanes made in that order would swap (apps/k7-daw-backend/packages/k7-runtime-server/docs/diff.md).
    if (std::any_of(d.begin(), d.end(), [](const Change& c) { return c.kind == ChangeKind::TrackAdded; })) {
        auto& s = impl_->session(session);
        removePreviewLane(edit);
        const int had = te::getAudioTracks(edit).size();
        // Anything but one lane per kept track means this edit is not what the baseline says; the rebuild is the answer that cannot be wrong.
        if (had != (int)s.current.tracks.size() || had != (int)s.levelMeters.size()) {
            applyFull(session, target, baseDir);
            return;
        }
        edit.ensureNumberOfAudioTracks((int)target.tracks.size());
        auto lanes = te::getAudioTracks(edit);
        for (int i = had; i < lanes.size() && i < (int)target.tracks.size(); ++i) {
            lanes[i]->setName(juce::String(target.tracks[(size_t)i].name));
            applyTrackParams(*lanes[i], target.tracks[(size_t)i]);
            appendLevelMeter(s, *lanes[i]);
        }
    }

    // Every lane is found through TARGET: a removal, a reorder or a mid-song insert has rebuilt already, so the kept tracks sit at the same index in both.
    for (const auto& c : d) {
        switch (c.kind) {
            case ChangeKind::TempoChanged:
                edit.tempoSequence.getTempo(0)->setBpm(c.doubleValue);
                break;
            // In place, which is the point of it having a change at all: a rebuild replaces the Edit and the transport with it, so it would stop the song.
            case ChangeKind::MasterVolumeChanged:
                if (auto* mg = dynamic_cast<studio::MasterGainPlugin*>(
                        impl_->session(session).masterGain.get()))
                    mg->setGainDb(static_cast<float>(c.doubleValue));
                break;
            case ChangeKind::TimeSignatureChanged:
                if (auto* ts = edit.tempoSequence.getTimeSig(0)) {
                    ts->numerator = c.intA;
                    ts->denominator = c.intB;
                }
                break;
            case ChangeKind::TrackAdded:
                break;  // its lane was made above, before the loop
            case ChangeKind::TrackRenamed:
                if (auto* t = trackById(edit, c.trackId, target); t && c.track)
                    t->setName(juce::String(c.track->name));
                break;
            case ChangeKind::TrackParamsChanged:
                if (auto* t = trackById(edit, c.trackId, target); t && c.track)
                    applyTrackParams(*t, *c.track);
                break;
            case ChangeKind::TrackInputChanged:
            case ChangeKind::TrackOutputChanged:
                break;  // deferred to after the loop — see below
            case ChangeKind::ClipAdded:
                // A disabled clip is placed and silent, as the full build has it (EditBuilder): nothing is inserted.
                if (auto* t = trackById(edit, c.trackId, target); t && c.clip && !c.clip->disabled) {
                    if (c.clip->type == ClipType::Midi) insertMidiClip(edit, *t, *c.clip);
                    else insertClip(engine, edit, *t, *c.clip, baseDir);
                }
                break;

            case ChangeKind::ClipRemoved:
                // What lets a live-streamed pattern prune played clips instead of accumulating them.
                if (auto* t = trackById(edit, c.trackId, target); t && c.clip)
                    removeClipFor(*t, *c.clip);
                break;
            case ChangeKind::ClipMoved:
                // Re-INSERT, not reposition: everything a clip carries is applied at insert time, so setStart/setLength would drop all but two. docs/engineHost.md.
                if (auto* t = trackById(edit, c.trackId, target); t && c.clip) {
                    removeClipFor(*t, *c.clip);
                    // …and only an ENABLED clip goes back in: muting one is this re-insert, with nothing to insert.
                    if (c.clip->disabled) break;
                    if (c.clip->type == ClipType::Midi) insertMidiClip(edit, *t, *c.clip);
                    else insertClip(engine, edit, *t, *c.clip, baseDir);
                }
                break;
            /** The one new plugin into the LIVE track rather than a whole rebuild, positioned off the LIVE plugin list; whatever does not hold falls back. docs/engineHost.md. */
            case ChangeKind::PluginAdded: {
                const auto rebuild = [&] { applyFull(session, target, baseDir); };
                auto* t = trackById(edit, c.trackId, target);
                const TrackDoc* td = nullptr;
                for (const auto& x : target.tracks)
                    if (x.id == c.trackId) { td = &x; break; }
                if (t == nullptr || td == nullptr || !c.plugin) { rebuild(); return; }

                // A tap between the modules makes "after the previous one" ambiguous, and is rare enough not to guess at, so the rebuild takes it.
                for (int i = 0; i < t->pluginList.size(); ++i)
                    if (dynamic_cast<WaveformTapPlugin*>(t->pluginList[i]) != nullptr) { rebuild(); return; }

                int docPos = -1;
                for (size_t i = 0; i < td->plugins.size(); ++i)
                    if (td->plugins[i].id == c.plugin->id) { docPos = static_cast<int>(i); break; }
                if (docPos < 0) { rebuild(); return; }

                int at = 0;   // first in the chain: the front, exactly where populateEdit would put it
                if (docPos > 0) {
                    auto prev = impl_->session(session).pluginsById.find(td->plugins[docPos - 1].id);
                    if (prev == impl_->session(session).pluginsById.end() || prev->second == nullptr) {
                        rebuild();
                        return;
                    }
                    if (t->pluginList.indexOf(prev->second.get()) < 0) { rebuild(); return; }
                    // Past the previous module's @mix pair too, or the new one would land inside it.
                    at = indexAfterModule(t->pluginList, prev->second.get());
                }

                auto pl = addPlugin(edit, *t, *c.plugin, at);
                // Null means it could not be instantiated — already warned by addPlugin, and a rebuild would fail identically, so leave the rest of the song playing.
                if (pl == nullptr) break;
                // Its second input, now: every lane of TARGET exists, those this diff added included (made before the loop).
                if (!c.plugin->sidechainFrom.empty()) wireSidechain(edit, *pl, c.plugin->sidechainFrom, target);
                impl_->session(session).pluginsById[c.plugin->id] = pl;
                if (!c.plugin->presetSave.empty())
                    impl_->session(session).presetSaveById[c.plugin->id] = c.plugin->presetSave;
                break;
            }

            case ChangeKind::TrackRemoved:
            case ChangeKind::TracksReordered:
            case ChangeKind::SendsRewired:
                break;  // unreachable (the list's verdict is a rebuild), like SampleRateChanged
            // In place, since the routing signature is unchanged: the fader-drag case, which a rebuild would stop the song for.
            case ChangeKind::SendLevelChanged:
                applySendLevels(edit, target, c.trackId);
                break;
            /** Take the one plugin out of the LIVE chain: a rebuild replaces the Edit and the transport with it, so unlinking a module would stop the song. */
            case ChangeKind::PluginRemoved: {
                if (!c.plugin) break;
                auto& s = impl_->session(session);
                auto it = s.pluginsById.find(c.plugin->id);
                // Absent from the graph: it never instantiated, so there is nothing to remove and a rebuild would produce the same nothing more slowly.
                if (it == s.pluginsById.end() || it->second == nullptr) {
                    s.pluginsById.erase(c.plugin->id);
                    break;
                }
                // Its own waveform taps go WITH it, the wish kept: a module re-made under the same id is tapped again by the apply's end.
                for (const char* side : {"input", "output"})
                    removeWaveformTapPlugin(session, c.plugin->id + ":" + side);
                // The editor window points at the plugin, so it closes first — the order teardownProjectState observes for exactly this reason.
                s.pluginWindows.erase(c.plugin->id);
                removeMixPair(*it->second);
                // A recorder lets go of its ring BEFORE it leaves: the ring is retired on a timer, and the old graph may still run this plugin.
                if (auto* rec = dynamic_cast<RecorderPlugin*>(it->second.get())) rec->setTap(nullptr);
                it->second->deleteFromParent();
                s.pluginsById.erase(it);
                s.presetSaveById.erase(c.plugin->id);
                s.lastSavedState.erase(c.plugin->id);
                s.paramProbes.erase(c.plugin->id);
                // watchedParams is deliberately NOT cleared: a client's interest in an id outlives the plugin behind it, exactly as across a rebuild.
                break;
            }
            /** The same instance, another preset, model, IR, record or second input — so its tails and its place survive (apps/k7-daw-backend/packages/k7-runtime-server/docs/diff.md). */
            case ChangeKind::PluginReloaded: {
                if (!c.plugin) break;
                auto it = impl_->session(session).pluginsById.find(c.plugin->id);
                // Never instantiated: a rebuild would fail the same way.
                if (it == impl_->session(session).pluginsById.end() || it->second == nullptr) break;
                const PluginDoc* was = nullptr;
                for (const auto& t : impl_->session(session).current.tracks)
                    for (const auto& p : t.plugins)
                        if (p.id == c.plugin->id) was = &p;
                loadPluginFiles(edit, *it->second, *c.plugin, was);
                // A model or a cabinet moves the module's latency, and no rebuild follows to tell its blend.
                if (auto* blend = studio::mixBlendOf(*it->second)) blend->refreshLatency();
                // A preset or a Surge patch sets every parameter it holds, so the document's text params go back on top, as at insert.
                if (was == nullptr || was->path != c.plugin->path || was->surgePatch != c.plugin->surgePatch)
                    applyPluginParams(*it->second, c.plugin->params);
                wireSidechain(edit, *it->second, c.plugin->sidechainFrom, target);
                break;
            }
            case ChangeKind::PluginParamChanged: {
                // One plugin's RUN of changes goes in one call, at its first: the parameter table is built once, not once per knob.
                const auto at = static_cast<size_t>(&c - d.data());
                const auto sameRun = [&](size_t i) {
                    return d[i].kind == ChangeKind::PluginParamChanged && d[i].pluginId == c.pluginId;
                };
                if (at > 0 && sameRun(at - 1)) break;
                std::unordered_map<std::string, double> run;
                for (size_t i = at; i < d.size() && sameRun(i); ++i) run[d[i].paramName] = d[i].paramValue;
                // Keyed by the display name applyPluginParams() and namedParams() share; an id absent from the edit failed to instantiate.
                if (auto it = impl_->session(session).pluginsById.find(c.pluginId);
                    it != impl_->session(session).pluginsById.end() && it->second != nullptr) {
                    applyPluginParams(*it->second, run);
                    // A bipolar curve rides around the knob and was baked around its OLD value, so it is baked again (docs/editBuilder.md).
                    for (const auto& t : target.tracks)
                        if (t.id == c.trackId)
                            for (const auto& lane : t.automation)
                                if (lane.bipolar && lane.pluginId == c.pluginId && run.count(lane.param) != 0)
                                    applyAutomationLane(edit, *it->second, lane);
                }
                break;
            }
            case ChangeKind::PluginEnabledChanged:
                // Bypass on the LIVE plugin, which stays in the chain passing its input through; deliberately not a rebuild, which would restart every other plugin.
                if (c.plugin)
                    if (auto it = impl_->session(session).pluginsById.find(c.plugin->id);
                        it != impl_->session(session).pluginsById.end() && it->second != nullptr)
                        it->second->setEnabled(c.enabled);
                break;
            case ChangeKind::PatternChanged:
                // The new source onto the LIVE plugin's state, which PatternPlugin listens to; the lane keeps its notes and its time.
                if (c.plugin)
                    if (auto it = impl_->session(session).pluginsById.find(c.plugin->id);
                        it != impl_->session(session).pluginsById.end() && it->second != nullptr)
                        it->second->state.setProperty("pattern", juce::String(c.plugin->patternSource), nullptr);
                break;
            case ChangeKind::AutomationChanged:
                // Re-bake the lane onto its target plugin's parameter curve, keyed by the plugin id it carries; one absent from the edit is skipped, like a param change.
                if (c.automation)
                    if (auto it = impl_->session(session).pluginsById.find(c.automation->pluginId);
                        it != impl_->session(session).pluginsById.end() && it->second != nullptr)
                        applyAutomationLane(edit, *it->second, *c.automation);
                break;
            case ChangeKind::SampleRateChanged:
                break;  // unreachable (the list's verdict is a rebuild)
        }
    }

    // Solo is global, and a per-track diff carries only the changed track — so re-apply mute across all of them, live ones over it.
    settleLiveMix(impl_->session(session), target);
    applySoloMute(edit, heardOf(target, impl_->session(session).liveMix));

    // A recorder added in place needs its ring as much as a rebuilt one, and one removed mid-take has its take filed (docs/recorder.md).
    attachRecorderTaps(session);
    // A module re-made in place (an engine switch, a re-add) lost its taps with its plugin: the wish places them on the new one.
    reassertWaveformTaps(session);

    // The engine now reflects `target` for every implemented change kind, so adopt it as the next diff's baseline; nothing reads `target` past here.
    impl_->session(session).current = std::move(target);
    impl_->session(session).baseDir = baseDir;

    // Re-assert the click: the metronome flag is not a tracked ChangeKind, so a toggle arrives as an otherwise-empty diff, applied here like solo and mute above.
    applyMetronome(session);

    // Inputs go last, once `current` is the new baseline: applyTrackInput maps a track id to its lane THROUGH it, and a track this diff added exists only in `target`.
    for (const auto& c : d)
        if (c.kind == ChangeKind::TrackInputChanged && c.track)
            applyTrackInput(session, *c.track);
    // Outputs for the same reason, and after them because enabling an output device rebuilds the wave list under both.
    for (const auto& c : d)
        if (c.kind == ChangeKind::TrackOutputChanged && c.track)
            applyTrackOutput(session, *c.track);
}

// The count-in in bars, mapped to Tracktion's CountIn enum, which caps at two (0 means none); during one it rolls those bars and clicks them, metronome or not.
static te::Edit::CountIn countInModeFor(int bars) {
    if (bars <= 0) return te::Edit::CountIn::none;
    if (bars == 1) return te::Edit::CountIn::oneBar;
    return te::Edit::CountIn::twoBar;
}

// Play — and record the armed tracks if THIS SESSION's enable is on; arming alone only marks a track as wanting to, so tracks can stay armed while auditioning.
void EngineHost::play(const std::string& session) {
    auto* tc = impl_->transport(session);
    if (tc == nullptr) return;

    // `setCountInMode` is engine-GLOBAL rather than an Edit property and writes Settings.xml, hence the guard and why it stays inside the transport calls. docs/engineHost.md.
    const auto setCountIn = [this, &session](te::Edit::CountIn mode) {
        auto* edit = impl_->session(session).edit.get();
        if (edit == nullptr || impl_->countInApplied == (int)mode) return;
        edit->setCountInMode(mode);
        impl_->countInApplied = (int)mode;
    };

    // A loop always starts from its top, so drop the playhead onto the start; Tracktion wraps back on its own.
    if (tc->looping) tc->setPosition(tc->getLoopRange().getStart());
    if (impl_->session(session).recordEnabled && prepareTakes(session)) {
        // Counting in until recordingStarted says where the punch is: a record press before then cancels the roll.
        impl_->session(session).punchAt = std::numeric_limits<double>::infinity();
        // Count-in applies to the record roll only, so a plain play clears it and an earlier record's count cannot linger onto ordinary playback.
        setCountIn(countInModeFor(impl_->session(session).current.countIn));
        // The armed track is muted at the punch-in by RecordListener::recordingStarted, not here: the old clips stay audible through the count-in (docs/engineHost.md).
        tc->record(false);
    } else if (impl_->session(session).recordEnabled) {
        // Record on with no audio lane to take: the browser captures a MIDI or picture lane, and still owes it a count-in.
        impl_->session(session).punchAt = std::numeric_limits<double>::infinity();
        setCountIn(countInModeFor(impl_->session(session).current.countIn));
        tc->record(false, true);
    } else {
        setCountIn(te::Edit::CountIn::none);
        tc->play(false);
    }
}
// Creating, unlike the readers around it: a client saying "rolling me records" is declaring it drives this project, the same way subscribing to its audio is.
void EngineHost::setRecordEnabled(const std::string& session, bool on) {
    // Turning it OFF never creates — a session nobody has is already not recording.
    if (!on) {
        if (auto* s = impl_->find(session)) {
            s->recordEnabled = false;
            // Off mid-roll ENDS the take and keeps playing; during the count-in there is no take yet, so the roll stops (docs/engineHost.md).
            if (auto* tc = impl_->transport(session); tc != nullptr && tc->isRecording()) {
                if (tc->getPosition().inSeconds() < s->punchAt) {
                    stop(session);
                } else {
                    ++s->rollGen;
                    tc->stopRecording(false);
                    restorePunchMute(*s);
                }
            }
        }
    } else {
        impl_->session(session).recordEnabled = true;
    }
    // Named, because two services on one engine are otherwise indistinguishable in the log.
    std::cerr << "[rec] record " << (on ? "enabled" : "disabled") << " for '" << session << "'\n";
}
bool EngineHost::recordEnabled(const std::string& session) const {
    auto* s = impl_->find(session);
    return s != nullptr && s->recordEnabled;
}

// find(), not session(): asking whether a session is being watched must not conjure one.
bool EngineHost::sessionWatched(const std::string& session) const {
    auto* s = impl_->find(session);
    return s != nullptr && (!s->waveformPlugins.empty() || !s->watchedParams.empty());
}

// Project the doc's metronome flag onto the click track, reading `current`, which every apply path sets first; emphasise-bars stays on always, being the feature itself.
void EngineHost::applyMetronome(const std::string& session) {
    if (!impl_->session(session).edit) return;
    impl_->session(session).edit->clickTrackEnabled = impl_->session(session).current.metronome;
    impl_->session(session).edit->clickTrackEmphasiseBars = true;
    // The level through Tracktion's setter, which clamps to 0.2..1 and remembers it in property storage; the doc still wins, this running on every apply.
    impl_->session(session).edit->setClickTrackVolume(
        (float) impl_->session(session).current.metronomeLevel);
}
// Stopping the transport stops FEEDING the graph, which is not the same as ending the notes already
// in it: a note-on delivered before the stop has no note-off coming, and the chord hangs. So every
// stop lets go — the notes, and not the tails. See docs/panic.md.
void EngineHost::stop(const std::string& session) {
    // find(), never session(): stopping a project nobody sent must not conjure one.
    auto* s = impl_->find(session);
    if (s == nullptr) return;
    if (auto* tc = s->transport()) {
        // A record roll's stop switches record OFF: left on, the next Play would be another take, muting the armed lane.
        if (tc->isRecording()) s->recordEnabled = false;
        tc->stop(false, false);
    }
    if (s->edit) {
        // Any punch-in mute still waiting on its timer belongs to the roll this stop ended.
        ++s->rollGen;
        te::midiPanic(*s->edit, false);
        // A stop ends the take, so restore the mute the record roll applied at the punch-in (docs/engineHost.md).
        restorePunchMute(*s);
    }
}

// …and the one for a stop that did not work: the same, plus reset(), which is what kills a reverb
// tail and re-seats a plugin whose own state is stuck. Two gestures, one flag apart (docs/panic.md).
void EngineHost::panic(const std::string& session) {
    auto* s = impl_->find(session);
    if (s == nullptr) return;
    if (auto* tc = s->transport()) tc->stop(false, false);
    ++s->rollGen;
    restorePunchMute(*s);
    if (s->edit) te::midiPanic(*s->edit, true);
}
// A jump while playing ends what was sounding, tails included; stopped, it leaves a stop's tail alone (docs/panic.md).
static void releaseIfPlaying(te::TransportControl& tc, te::Edit* edit) {
    if (edit != nullptr && tc.isPlaying()) releaseOnSeek(*edit);
}

void EngineHost::rewind(const std::string& session) {
    if (auto* tc = impl_->transport(session)) {
        tc->setPosition(tt::TimePosition());
        releaseIfPlaying(*tc, impl_->session(session).edit.get());
    }
}

// Set the loop region and enable or disable looping; `enabled` false keeps the range, so re-enabling reuses it.
void EngineHost::setLoop(const std::string& session, double startSeconds, double endSeconds, bool enabled) {
    auto* tc = impl_->transport(session);
    if (tc == nullptr) return;
    tc->setLoopRange(tt::TimeRange::between(tt::TimePosition::fromSeconds(startSeconds),
                                            tt::TimePosition::fromSeconds(endSeconds)));
    tc->looping = enabled;
}

EngineHost::LoopState EngineHost::loop(const std::string& session) const {
    auto* tc = impl_->transport(session);
    if (tc == nullptr) return {};
    const auto range = tc->getLoopRange();
    return {tc->looping.get(), range.getStart().inSeconds(), range.getEnd().inSeconds()};
}

// Scrub to an absolute position in seconds; Tracktion keeps playing from the new spot if the transport rolls.

// On `current` with the live overlay, never into it: the click's document must still see the change in its diff (docs/engineHost.md).
void EngineHost::mixLive(const std::string& session, const std::string& track, std::optional<bool> mute,
                         std::optional<bool> solo) {
    auto* s = impl_->find(session);
    if (s == nullptr || !s->edit || s->halfBuilt || (!mute && !solo)) return;
    auto& live = s->liveMix[track];
    if (mute) live.mute = mute;
    if (solo) live.solo = solo;
    live.at = juce::Time::getMillisecondCounterHiRes();
    applySoloMute(*s->edit, heardOf(s->current, s->liveMix));
}

void EngineHost::seek(const std::string& session, double seconds) {
    if (auto* tc = impl_->transport(session)) {
        tc->setPosition(tt::TimePosition::fromSeconds(std::max(0.0, seconds)));
        releaseIfPlaying(*tc, impl_->session(session).edit.get());
    }
}

bool EngineHost::isPlaying(const std::string& session) const {
    auto* tc = impl_->transport(session);
    return tc && tc->isPlaying();
}

double EngineHost::playheadSeconds(const std::string& session) const {
    auto* tc = impl_->transport(session);
    return tc ? tc->getPosition().inSeconds() : 0.0;
}

// --- Sample preview -----------------------------------------------------------

namespace {
constexpr int kPreviewNote = 72;   // the sampler's default keyNote — plays at native pitch
const juce::String kPreviewTrackName = "__studio_preview__";
// An audition with no length stops here: the sampler decodes the whole excerpt on the message thread first (docs/engineHost.md).
constexpr double kAuditionCapSeconds = 30.0;

void removePreviewLane(te::Edit& edit) {
    for (auto* t : te::getAudioTracks(edit))
        if (t != nullptr && t->getName() == kPreviewTrackName) {
            edit.deleteTrack(t);   // made again on the next audition
            return;
        }
}

// Find, or lazily create, the hidden sampler behind the editor's play buttons: an extra track at the END of the edit, outside the doc, so no doc index shifts.
te::SamplerPlugin* ensurePreviewSampler(te::Edit& edit) {
    te::AudioTrack* track = nullptr;
    for (auto* t : te::getAudioTracks(edit))
        if (t != nullptr && t->getName() == kPreviewTrackName) { track = t; break; }
    if (track == nullptr) {
        auto created =
            edit.insertNewAudioTrack(te::TrackInsertPoint::getEndOfTracks(edit), nullptr);
        track = created.get();
        if (track == nullptr) return nullptr;
        track->setName(kPreviewTrackName);
    }
    auto samplers = track->pluginList.getPluginsOfType<te::SamplerPlugin>();
    if (! samplers.isEmpty()) return samplers.getFirst();
    auto plugin = edit.getPluginCache().createNewPlugin(te::SamplerPlugin::xmlTypeName, {});
    track->pluginList.insertPlugin(plugin, 0, nullptr);
    return dynamic_cast<te::SamplerPlugin*>(plugin.get());
}
}  // namespace

void EngineHost::previewSample(const std::string& session, const std::string& file, double startSeconds,
                               double lengthSeconds) {
    if (! impl_->session(session).edit) return;   // nothing loaded — nothing to play through
    auto& edit = *impl_->session(session).edit;
    // SamplerPlugin resolves its source through a SourceFileReference, which needs this resolver for an absolute path; already set on a built edit, set again defensively.
    edit.filePathResolver = [](const juce::String& s) { return juce::File(s); };
    auto* sampler = ensurePreviewSampler(edit);
    if (sampler == nullptr) return;
    sampler->allNotesOff();
    for (int i = sampler->getNumSounds(); --i >= 0;) sampler->removeSound(i);
    const double length = lengthSeconds > 0.0 ? lengthSeconds : kAuditionCapSeconds;
    if (! addRackSound(edit, *sampler, file, "preview", kPreviewNote, startSeconds, length))
        return;
    // addSound loads asynchronously, so fire the note on the NEXT message-thread turn; the ref-counted handle keeps the plugin alive if the edit goes meanwhile.
    te::Plugin::Ptr keepAlive{sampler};
    juce::MessageManager::callAsync([keepAlive] {
        if (auto* s = dynamic_cast<te::SamplerPlugin*>(keepAlive.get())) {
            juce::BigInteger keys;
            keys.setBit(kPreviewNote);
            s->allNotesOff();   // clear the highlight so an identical note retriggers
            s->playNotes(keys);
        }
    });
}

void EngineHost::previewNote(const std::string& session, const std::string& trackId, int key,
                             float velocity) {
    auto* s = impl_->find(session);
    if (s == nullptr || ! s->edit) return;   // nothing loaded — nothing to play through
    auto* track = trackById(*s->edit, trackId, s->current);
    if (track == nullptr) return;
    // Never 0: a note-on with velocity 0 IS a note-off, so the quietest audition would be silence.
    const int vel = juce::jlimit(1, 127, (int) std::lround(velocity * 127.0f));
    // playGuideNote owns the note-off on a 100 ms timer, and forceNote skips a preference about a HOST's keyboard (apps/k7-daw-backend/packages/k7-runtime-server/docs/protocol.md).
    track->playGuideNote(juce::jlimit(0, 127, key), te::MidiChannel(1), vel, true, true, true);
}

void EngineHost::liveMidi(const std::string& session, const std::string& trackId,
                          const std::vector<uint8_t>& bytes) {
    auto* s = impl_->find(session);
    if (s == nullptr || ! s->edit) return;
    auto* track = trackById(*s->edit, trackId, s->current);
    if (track == nullptr || bytes.empty() || bytes.size() > 3) return;
    // Channel messages only: sysex and the system bytes mean nothing to one track.
    if (bytes[0] < 0x80 || bytes[0] >= 0xF0) return;
    juce::MidiMessage m(bytes.data(), (int) bytes.size());
    // Channel 1, where the audition note plays: whatever channel the keyboard sends on, the lane's instrument hears it.
    m.setChannel(1);
    track->injectLiveMidiMessage(m, {});
}

float EngineHost::trackLevelDb(const std::string& session, int trackIndex) const {
    // Peak dB since the last poll, off the track's LevelMeterPlugin client; reading CLEARS, so each poll is a fresh peak. -100 dB when there is no meter yet.
    auto* s = impl_->find(session);
    if (s == nullptr || trackIndex < 0 || trackIndex >= (int)s->levelClients.size())
        return -100.0f;
    auto& client = *s->levelClients[static_cast<size_t>(trackIndex)];
    const float l = client.getAndClearAudioLevel(0).dB;
    const float r = client.getAndClearAudioLevel(1).dB;
    return std::max(l, r);
}

// --- Waveform taps -----------------------------------------------------------

void EngineHost::enableWaveformTap(const std::string& session, const std::string& id, const std::string& side) {
    // Two sides and no others: a module's removal takes exactly these two taps with it, so any other key would outlive it.
    if (side != "input" && side != "output") return;
    const std::string key = id + ":" + side;
    // The wish first: a tap asked for before the project is built, or lost to a rebuild, is placed by the next apply.
    impl_->session(session).waveformWanted.insert(key);
    if (impl_->session(session).waveformPlugins.count(key)) return;  // already active
    if (!impl_->session(session).edit) {
        std::cerr << "[tap] " << key << " waits: no project built yet\n";
        return;
    }

    // Find the plugin BY ID and the track from the plugin: a client has no track index to send, and the PLUGIN's display name is not the MODULE's. docs/engineHost.md.
    auto found = impl_->session(session).pluginsById.find(id);
    if (found == impl_->session(session).pluginsById.end() || found->second == nullptr) {
        std::cerr << "[tap] " << key << " waits: no plugin of that id\n";
        return;
    }
    te::Plugin* target = found->second.get();

    te::AudioTrack* track = nullptr;
    for (auto* t : te::getAudioTracks(*impl_->session(session).edit))
        if (t->pluginList.indexOf(target) >= 0) {
            track = t;
            break;
        }
    if (track == nullptr) {   // in the doc but not in the graph — nothing to tap
        std::cerr << "[tap] " << key << " waits: its plugin is on no track\n";
        return;
    }

    // "input" taps BEFORE the module and its split, "output" AFTER it and its blend: never between a module and its @mix pair.
    const int insertIndex = (side == "input") ? studio::indexBeforeModule(track->pluginList, target)
                                              : studio::indexAfterModule(track->pluginList, target);

    // Created via the plugin cache, where registerBuiltInPlugins put its type.
    auto tapPlugin = impl_->session(session).edit->getPluginCache().createNewPlugin(
        studio::WaveformTapPlugin::xmlTypeName, {});
    if (!tapPlugin) return;

    track->pluginList.insertPlugin(tapPlugin, insertIndex, nullptr);
    // A plugin list that refuses one says nothing, so the tap is looked for where it was put.
    if (track->pluginList.indexOf(tapPlugin.get()) < 0) {
        std::cerr << "[tap] " << key << " refused by its track's plugin list\n";
        return;
    }

    // The plugin's tap() is the ring the message thread drains; this map owns a reference keeping it alive, as does the track's pluginList.
    impl_->session(session).waveformPlugins[key] = tapPlugin;
    std::cerr << "[tap] " << key << " placed\n";
}

void EngineHost::disableWaveformTap(const std::string& session, const std::string& id, const std::string& side) {
    const std::string key = id + ":" + side;
    impl_->session(session).waveformWanted.erase(key);
    removeWaveformTapPlugin(session, key);
}

void EngineHost::reassertWaveformTaps(const std::string& session) {
    auto* s = impl_->find(session);
    if (s == nullptr) return;
    // A copy, since enabling one re-inserts its key into the set being walked.
    const auto wanted = s->waveformWanted;
    for (const auto& key : wanted) {
        const auto cut = key.rfind(':');
        if (cut == std::string::npos || s->waveformPlugins.count(key)) continue;
        enableWaveformTap(session, key.substr(0, cut), key.substr(cut + 1));
    }
}

void EngineHost::removeWaveformTapPlugin(const std::string& session, const std::string& key) {
    auto it = impl_->session(session).waveformPlugins.find(key);
    if (it == impl_->session(session).waveformPlugins.end()) return;

    // Remove from the plugin list, dropping the plugin from the chain and releasing the reference.
    if (auto* plugin = it->second.get())
        plugin->deleteFromParent();
    impl_->session(session).waveformPlugins.erase(it);
}

std::map<std::string, std::vector<WaveformEnvelope>> EngineHost::drainAllWaveformTaps(const std::string& session) {
    std::map<std::string, std::vector<WaveformEnvelope>> result;
    auto* s = impl_->find(session);
    if (s == nullptr) return result;
    for (auto& [key, plugin] : s->waveformPlugins) {
        auto* tapPlugin = dynamic_cast<studio::WaveformTapPlugin*>(plugin.get());
        if (!tapPlugin) continue;
        auto data = tapPlugin->tap().drain();
        if (!data.empty()) result[key] = std::move(data);
    }
    return result;
}

// --- Audio broadcast ---------------------------------------------------------

void EngineHost::enableBroadcast(const std::string& session, bool on) {
    // Turning it OFF never creates — silencing a session nobody has is already true; turning it ON does, subscribing being a client declaring it drives one.
    if (!on) {
        auto* s = impl_->find(session);
        if (s == nullptr) return;
        s->broadcastWanted = false;
        if (auto* p = s->broadcastPlugin.get()) p->deleteFromParent();
        s->broadcastPlugin = nullptr;
        return;
    }
    impl_->session(session).broadcastWanted = true;
    if (impl_->session(session).broadcastPlugin != nullptr) return;   // already tapping
    if (!impl_->session(session).edit) return;                        // reasserted by buildLevelMeters later

    // On the MASTER list, beside the level meter and after the output gain both of them follow, so a listener hears exactly what leaves for the interface.
    auto tap = impl_->session(session).edit->getPluginCache().createNewPlugin(
        studio::BroadcastTapPlugin::xmlTypeName, {});
    if (!tap) return;
    // Point it at the ring BEFORE it joins the list: once inserted an audio callback can reach it at any moment, and a plugin with no ring yet drops those blocks.
    if (auto* bt = dynamic_cast<studio::BroadcastTapPlugin*>(tap.get())) {
        bt->setTap(&impl_->session(session).broadcastRing);
        bt->setSilence(&impl_->session(session).outputSilenced);
    }
    // Appended: the output trim is the OUT node's own param and goes on ahead of both readers, so the tap has nothing left to stay in front of.
    impl_->session(session).edit->getMasterPluginList().insertPlugin(tap, -1, nullptr);
    impl_->session(session).broadcastPlugin = tap;
}

void EngineHost::silenceOutput(const std::string& session, bool on) {
    if (!on) {
        if (auto* s = impl_->find(session)) s->outputSilenced.store(false, std::memory_order_relaxed);
        return;
    }
    impl_->session(session).outputSilenced.store(true, std::memory_order_relaxed);
}

std::vector<float> EngineHost::drainLoudness(const std::string& session) {
    std::vector<float> out;
    auto* s = impl_->find(session);
    if (s == nullptr) return out;
    float v = 0.0f;
    while (s->loudnessRing.pop(v)) out.push_back(v);
    return out;
}

EngineHost::BroadcastChunk EngineHost::drainBroadcast(const std::string& session, size_t maxFrames) {
    // SENDER THREAD, so it takes the registry lock (docs/sessions.md): the ring needs none, but finding it in a map the message thread writes does.
    BroadcastChunk chunk;
    impl_->sessions.withSession(session, [&](Session& s) {
        const auto d = s.broadcastRing.drain(chunk.samples, maxFrames);
        chunk.frames = d.frames;
        chunk.lostFrames = d.lostFrames;
        chunk.sampleRate = s.broadcastRing.sampleRate();
    });
    return chunk;
}

void EngineHost::skipBroadcastToLive(const std::string& session) {
    // SENDER THREAD, like drainBroadcast above.
    impl_->sessions.withSession(session, [](Session& s) { s.broadcastRing.skipToLive(); });
}

size_t EngineHost::reapEmptySessions(double ttlMs) {
    const double now = juce::Time::getMillisecondCounterHiRes();
    size_t gone = 0;
    for (const auto& id : impl_->ids()) {
        auto* s = impl_->find(id);
        if (s == nullptr || !s->reapable(now, ttlMs)) continue;
        impl_->drop(id);
        ++gone;
    }
    if (gone > 0)
        std::cerr << "[sessions] reaped " << gone << " empty session(s)\n";
    return gone;
}

// Creating, like the other verbs a client declares with: a socket saying "I am driving X" is the moment X starts existing as far as this engine is concerned.
void EngineHost::addDriver(const std::string& session) {
    // The cap the socket enforces on every other verb, here too: a driver's `whoami` is a probe there, and would create past it.
    if (impl_->find(session) == nullptr && impl_->ids().size() >= kMaxSessions) return;
    auto& s = impl_->session(session);
    ++s.drivers;
    s.noDriverSinceMs = 0.0;   // somebody is here; the clock stops
    s.lastTouchedMs = juce::Time::getMillisecondCounterHiRes();
}

// NOT creating: a socket closing must not conjure the session it was on. find() and nothing else.
void EngineHost::removeDriver(const std::string& session) {
    auto* s = impl_->find(session);
    if (s == nullptr || s->drivers <= 0) return;
    if (--s->drivers == 0) {
        s->noDriverSinceMs = juce::Time::getMillisecondCounterHiRes();
        std::cerr << "[sessions] '" << session << "' has no driver — freeing its project in "
                  << "a moment unless one comes back\n";
    }
}

bool EngineHost::releaseSlot() {
    const auto* s = impl_->find(kSlotSession);
    if (s == nullptr || s->edit == nullptr) return false;
    dropSession(kSlotSession);
    std::cerr << "[sessions] the slot's chain let go: a project was opened\n";
    return true;
}

size_t EngineHost::releaseAbandonedProjects(double graceMs) {
    const double now = juce::Time::getMillisecondCounterHiRes();
    size_t freed = 0;
    for (const auto& id : impl_->ids()) {
        auto* s = impl_->find(id);
        // The slot plays with nobody attached, by design: a page that drove it and left does not take it down.
        if (id == kSlotSession) continue;
        if (s == nullptr || !s->abandoned(now, graceMs)) continue;
        // A take in progress outlives its tab: a locked phone or a dropped network must not cut what is being recorded.
        const auto* tc = impl_->transport(id);
        if (anyRecording(id) || (tc != nullptr && tc->isRecording())) continue;
        // reset() and not drop(): the SESSION survives, so a tab coming back re-sends into the same slot and anything keyed on the id still means what it meant.
        reset(id);
        s->noDriverSinceMs = 0.0;   // freed once; do not report it again every sweep
        ++freed;
        std::cerr << "[sessions] '" << id << "' let go: its last driver left "
                  << (int)(graceMs / 1000.0) << "s ago\n";
    }
    return freed;
}

// --- Server support ----------------------------------------------------------

namespace {
// A message-thread timer that snapshots engine state and hands it to a callback.
class StateTimer : public juce::Timer {
public:
    StateTimer(EngineHost& h, std::function<void(const EngineHost::EngineState&)> cb, std::atomic<juce::uint32>& heartbeat)
        : host_(h), cb_(std::move(cb)), heartbeat_(heartbeat) {}

    void timerCallback() override {
        // The pulse HangWatch reads from its own thread: stamped first, so a tick that throws still says the thread is alive.
        heartbeat_.store(juce::Time::getMillisecondCounter() | 1u, std::memory_order_relaxed);
        // Not posted, so post()'s net does not cover it: an exception out of a timer callback is std::terminate.
        try {
            tick();
        } catch (const std::exception& e) {
            warn(std::string("the state tick failed: ") + e.what());
        } catch (...) {
            warn("the state tick failed (unknown exception)");
        }
    }

private:
    void tick() {
        // ONE FRAME PER SESSION, each carrying the id it describes, so the server sends a session's state only to the connections driving it.
        const auto ids = host_.sessionIds();
        for (const auto& sid : ids) emit(sid);
        // Forget the counters of sessions that went, so the maps track what exists.
        forgetGone(idleTicks_, ids);
        forgetGone(lastLoadMs_, ids);
        // The audio callback's pulse, once a second: a stalled driver otherwise freezes every transport with no error (docs/audioDevice.md).
        if (++pulseTicks_ >= kTicksPerPulse) {
            pulseTicks_ = 0;
            host_.checkAudioCallback();
            host_.checkXRuns();
        }
        // Ride this timer rather than add one: both sweeps are cheap.
        if (++ticks_ >= kTicksPerRelease) {
            ticks_ = 0;
            // Abandoned projects first, on their OWN cadence: a 45 s grace swept once a minute would take up to a minute and three quarters.
            host_.releaseAbandonedProjects(kDriverGraceMs);
            if (++releases_ >= kReleasesPerReap) {
                releases_ = 0;
                host_.reapEmptySessions(kSessionTtlMs);
            }
        }
    }

private:
    // Ten minutes untouched; dropping an EMPTY session is invisible, so the only cost of waiting is a map entry.
    static constexpr double kSessionTtlMs = 10 * 60 * 1000.0;
    /** How long a session keeps its project after its last driver went: a reload must survive it, a walk to the machine must not. See docs/sessions.md. */
    static constexpr double kDriverGraceMs = 45 * 1000.0;
    // Every five seconds at the 50 ms tick — a hundredth of the grace, so what a person sees is the grace and not the sweep.
    static constexpr int kTicksPerRelease = 100;
    static constexpr int kReleasesPerReap = 12;   // …and the empty-session sweep once a minute
    /** How many ticks an IDLE session skips before sending one anyway: five is 4 Hz, slow enough to leave a profile and quick enough to feel live. apps/k7-daw-backend/packages/k7-runtime-server/docs/protocol.md. */
    static constexpr int kIdleDivisor = 5;
    // Twenty ticks is one second: the callback watchdog's cadence (docs/audioDevice.md).
    static constexpr int kTicksPerPulse = 20;
    int pulseTicks_ = 0;
    // The floor under which a track reads as silent — the same −60 dB the surfaces call silence.
    static constexpr double kSilenceDb = -60.0;
    int ticks_ = 0;
    int releases_ = 0;
    std::map<std::string, int> idleTicks_;
    // A quarter second between two load reports of one session — a cost is read, not watched (docs/load.md).
    static constexpr double kLoadIntervalMs = 250.0;
    std::map<std::string, double> lastLoadMs_;

    template <typename V>
    static void forgetGone(std::map<std::string, V>& m, const std::vector<std::string>& ids) {
        if (m.size() <= ids.size()) return;
        for (auto it = m.begin(); it != m.end();) {
            if (std::find(ids.begin(), ids.end(), it->first) == ids.end())
                it = m.erase(it);
            else
                ++it;
        }
    }

    static bool allSilent(const std::vector<float>& db) {
        for (float v : db)
            if (v > kSilenceDb) return false;
        return true;
    }

    void emit(const std::string& session) {
        EngineHost::EngineState s;
        s.session = session;
        s.playing = host_.isPlaying(session);
        s.playheadSeconds = host_.playheadSeconds(session);
        s.loop = host_.loop(session);
        const auto& doc = host_.current(session);
        s.trackLevelsDb.reserve(doc.tracks.size());
        for (int i = 0; i < (int)doc.tracks.size(); ++i)
            s.trackLevelsDb.push_back(host_.trackLevelDb(session, i));
        // Live input levels ride the same frame as the output meters, indexed like trackLevelsDb — a UI drawing an armed track's input wants both at one rate.
        s.trackInputLevelsDb = host_.inputLevelsDb(session);
        // Armed tracks ride the state frame rather than a reply of their own: arming is state, not an event, and this is the channel every surface already watches.
        s.armedTracks = host_.armedTracks(session);
        s.recordEnabled = host_.recordEnabled(session);
        // The master output rides THIS frame rather than `io-levels`: a header meter is on screen whenever the app is, the I/O panel only while it is open.
        const auto master = host_.masterState(session);
        s.masterLevelDb = master.dB;
        s.masterOverload = master.overload;
        s.consoleOverload = master.consoleOverload;
        // Drained on every tick, idle or not, so a session waking up sends no stale blocks (docs/loudness.md).
        s.loudnessBlocks = host_.drainLoudness(session);

        /** Nothing is happening here, so most of these frames are not sent; the levels are in the test because an AUDITION sounds with the transport stopped. docs/engineHost.md. */
        const bool idle = !s.playing && !s.recordEnabled && s.armedTracks.empty() &&
                          // A recorder node is free-running: a rig capturing with the transport stopped looks idle, and its clock must keep moving (docs/recorder.md).
                          !host_.anyRecording(session) &&
                          !host_.sessionWatched(session) && allSilent(s.trackLevelsDb) &&
                          allSilent(s.trackInputLevelsDb);
        // Counting up to the divisor and back to zero, not modulo a counter that only grows: this runs for as long as the engine does.
        if (!idle)
            idleTicks_[session] = 0;
        else if (++idleTicks_[session] < kIdleDivisor)
            return;   // …and nothing is drained or pumped: an idle session has no tap and no watch
        else
            idleTicks_[session] = 0;

        s.waveformEnvelopes = host_.drainAllWaveformTaps(session);
        // …and the recorders' clocks and pictures; their writer thread is what puts the audio on disk.
        s.recorders = host_.pumpRecorders(session);
        // A platter carries its own clock, so `playheadSeconds` says nothing about it — docs/turntable.md.
        s.platterSeconds = host_.platterPositions(session);
        // Timed rather than counted, since an idle session emits one tick in five and a count could never land on it.
        const double now = juce::Time::getMillisecondCounterHiRes();
        if (auto& last = lastLoadMs_[session]; now - last >= kLoadIntervalMs) {
            last = now;
            s.hasLoad = true;
            s.pluginLoads = host_.pluginLoads(session);
            s.processBytes = processMemoryBytes();
        }
        cb_(s);
        // Watched params ride the same tick rather than their own timer, and after cb_, so a slow state consumer delays the params rather than the meters.
        host_.pumpPluginParamWatches(session);
    }

    EngineHost& host_;
    std::function<void(const EngineHost::EngineState&)> cb_;
    std::atomic<juce::uint32>& heartbeat_;
};

// The process leaves on a hang, for the supervisor to start a fresh one; the exit code says so, distinct from a crash's.
constexpr int kHungExitCode = 5;

// HangWatch's thread, never the message thread: said on stderr, then the exit, or inside the app a warning once (docs/hangWatch.md).
void onHang(Hang h) {
    if (h == Hang::callback)
        std::cerr << "[fatal] the audio callback has been inside the graph for " << kStuckCallbackMs / 1000
                  << " s — a plugin is hung, and nothing short of a restart frees the audio thread\n";
    else
        std::cerr << "[fatal] the message thread has not ticked for " << kStuckMessageThreadMs / 1000
                  << " s — the engine is wedged, and nothing short of a restart frees it\n";
    std::cerr.flush();
#ifdef STUDIO_ENGINE_IN_APP
    // Inside the app's own process, where exiting takes the app with it: said, and left alone.
    warn(h == Hang::callback ? "the audio engine is hung inside a plugin — restart the app"
                             : "the audio engine stopped responding — restart the app");
#else
    std::_Exit(kHungExitCode);   // unwinding would join a thread that never returns
#endif
}
}  // namespace

double EngineHost::messageThreadAgeMs() const {
    // Two atomics, so the socket thread may ask: what lets the supervisor tell a wedged engine from a live one.
    return static_cast<double>(ageMs(juce::Time::getMillisecondCounter(),
                                     impl_->messageHeartbeatMs.load(std::memory_order_relaxed)));
}

std::map<std::string, double> EngineHost::platterPositions(const std::string& session) const {
    std::map<std::string, double> out;
    // find(), never session(): a state poll must not conjure the session it is reporting on.
    const auto* s = impl_->find(session);
    if (s == nullptr) return out;
    for (const auto& [id, plugin] : s->pluginsById)
        if (auto* deck = dynamic_cast<TurntablePlugin*>(plugin.get()))
            out[id] = deck->needleSeconds();
    return out;
}

std::map<std::string, EngineHost::PluginLoad> EngineHost::pluginLoads(const std::string& session) const {
    std::map<std::string, PluginLoad> out;
    const auto* s = impl_->find(session);
    if (s == nullptr) return out;
    for (const auto& [id, plugin] : s->pluginsById) {
        if (plugin == nullptr) continue;
        PluginLoad l;
        l.cpu = plugin->getCpuUsage();
        if (const auto* held = dynamic_cast<const HeldMemory*>(plugin.get())) l.bytes = held->heldBytes();
        out[id] = l;
    }
    return out;
}

std::vector<std::string> EngineHost::sessionIds() const { return impl_->ids(); }

bool EngineHost::hasSession(const std::string& id) const { return impl_->find(id) != nullptr; }

std::vector<EngineHost::SessionInfo> EngineHost::sessionInfos() const {
    std::vector<SessionInfo> out;
    for (const auto& id : impl_->ids()) {
        // find(), never session(): the latter CREATES, so a listing would conjure the very sessions it is meant to report on.
        const auto* s = impl_->find(id);
        if (!s) continue;
        SessionInfo info;
        info.id = id;
        // `edit` and not the doc's name: ProjectDoc defaults to "untitled", so a session that exists holding nothing would read as a project called untitled.
        info.loaded = s->edit != nullptr;
        info.project = s->current.name;
        info.trackCount = static_cast<int>(s->current.tracks.size());
        info.playing = isPlaying(id);
        out.push_back(std::move(info));
    }
    return out;
}

void EngineHost::dropSession(const std::string& session) {
    // Tear the project down FIRST, then forget the slot: dropping the map entry alone would free an Edit the audio thread is still inside.
    reset(session);
    impl_->drop(session);
    // The slot gone, its footswitch's inputs go with it: the keyboards are the browser's again (docs/sessions.md).
    if (session == kSlotSession) setSlotFootswitch({});
}

void EngineHost::post(std::function<void()> fn) {
    // callAsync queues onto the JUCE message thread; safe from any thread.
    juce::MessageManager::callAsync([fn = std::move(fn)] {
        // The ONE net under every posted job: an exception out of a message callback is std::terminate, and a bad_alloc on a huge record is reachable.
        try {
            fn();
        } catch (const std::exception& e) {
            warn(std::string("an engine job failed: ") + e.what());
        } catch (...) {
            warn("an engine job failed (unknown exception)");
        }
    });
}

void EngineHost::onState(std::function<void(const EngineState&)> cb, int intervalMs) {
    auto timer = std::make_unique<StateTimer>(*this, std::move(cb), impl_->messageHeartbeatMs);
    timer->startTimer(intervalMs);            // must be started on the message thread
    impl_->stateTimer = std::move(timer);
    // Only a serving engine is watched: its timer is the heartbeat, and a CLI mode has neither (docs/hangWatch.md).
    auto* impl = impl_.get();
    impl_->hangWatchdog.start(std::chrono::milliseconds(1000),
                              {[] { return static_cast<std::uint32_t>(juce::Time::getMillisecondCounter()); },
                               [] { return static_cast<std::uint32_t>(te::studioCallbackEnteredMs.load(std::memory_order_relaxed)); },
                               [impl] { return static_cast<std::uint32_t>(impl->messageHeartbeatMs.load(std::memory_order_relaxed)); }},
                              onHang);
}

#if JUCE_ANDROID
namespace {
// Call a method of android.os.Looper: static `loop` when `self` is false, else `method` on this thread's own Looper.
void callLooper(const char* method, bool self) {
    auto* env = juce::getEnv();
    const jclass cls = env->FindClass("android/os/Looper");
    if (!self) {
        env->CallStaticVoidMethod(cls, env->GetStaticMethodID(cls, method, "()V"));
    } else if (const jobject mine = env->CallStaticObjectMethod(
                   cls, env->GetStaticMethodID(cls, "myLooper", "()Landroid/os/Looper;"))) {
        env->CallVoidMethod(mine, env->GetMethodID(cls, method, "()V"));
        env->DeleteLocalRef(mine);
    }
    env->DeleteLocalRef(cls);
}

// A Java exception a message left pending, logged and cleared; false when there was none. docs/android.md.
bool clearLooperException() {
    auto* env = juce::getEnv();
    if (!env->ExceptionCheck()) return false;
    std::cerr << "[looper] a message threw a Java exception; logged below, cleared, and the loop goes on\n";
    env->ExceptionDescribe();
    env->ExceptionClear();
    return true;
}
}  // namespace
#endif

#if JUCE_IOS
namespace {
// quit()'s word to run(): JUCE's stopDispatchLoop on iOS exits the process, the app's own.
std::atomic<bool> g_quitAsked{false};
}  // namespace
#endif

void EngineHost::run() {
#if JUCE_ANDROID
    // The message loop IS this thread's Looper — JUCE's Handler bound to it — so loop it until quit(). docs/android.md.
    // A throw unwinds loop() with the exception PENDING, and the teardown's next JNI call would abort on it: loop again instead.
    do {
        callLooper("loop", false);
    } while (clearLooperException());
#elif JUCE_IOS
    // JUCE's queue is this thread's run loop (CFRunLoopGetCurrent on iOS), spun in slices until quit() says. docs/ios.md.
    while (!g_quitAsked.load() && pumpMessages(100)) {
    }
#else
    // NOT runDispatchLoop(): on macOS that is `[NSApp run]`, and NSApp is nil here, so it returns instantly and the engine would exit ~0.3s after binding. docs/design.md.
    while (pumpMessages(100)) {
    }
#endif
}

void EngineHost::quit() {
#if JUCE_ANDROID
    // Quit the Looper run() spins, from ITS thread: stopDispatchLoop on Android finishes the app's Activity instead.
    juce::MessageManager::callAsync([] { callLooper("quitSafely", true); });
#elif JUCE_IOS
    g_quitAsked.store(true);
#else
    juce::MessageManager::getInstance()->stopDispatchLoop();
#endif
}

}  // namespace studio
