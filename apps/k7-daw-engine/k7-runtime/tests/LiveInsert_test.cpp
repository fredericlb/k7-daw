// LiveInsert_test.cpp — a plugin put into a session's LIVE edit, after its build, processes audio, however long the chain.
// The one thing a reader would get wrong: the audio is driven by hand, through Tracktion's hosted device,
// on a thread of its own while this one runs the message loop — no interface is opened.

#include "EngineHost.h"
#include "MessagePump.h"
#include "ProjectDiff.h"
#include "ProjectDoc.h"
#include "SettingsDir.h"
#include "test_harness.h"

#include <tracktion_engine/tracktion_engine.h>

#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <string>
#include <thread>

using namespace studio;
namespace te = tracktion::engine;

namespace {

constexpr double kRate = 48000.0;
constexpr int kBlock = 512;
// A full build fills Tracktion's default caps exactly — sixteen on a track with Tracktion's fader and meter and its own meter, four on the master list with its gain and meter.
constexpr int kTrackModules = 13;
constexpr int kMasterModules = 2;

juce::File bedRoot() {
    return juce::File::getSpecialLocation(juce::File::tempDirectory).getChildFile("k7-live-insert-test");
}

// Eight seconds of a 0.5 sine, longer than anything a test plays, so every block carries sound.
juce::File writeTone(const juce::File& dir) {
    const auto file = dir.getChildFile("tone.wav");
    juce::WavAudioFormat wav;
    std::unique_ptr<juce::OutputStream> out = file.createOutputStream();
    std::unique_ptr<juce::AudioFormatWriter> writer(wav.createWriterFor(out.get(), kRate, 1, 16, {}, 0));
    if (writer == nullptr) return {};
    out.release();
    juce::AudioBuffer<float> buf(1, (int)kRate * 8);
    for (int i = 0; i < buf.getNumSamples(); ++i)
        buf.setSample(0, i, 0.5f * (float)std::sin(2.0 * juce::MathConstants<double>::pi * 220.0 * i / kRate));
    writer->writeFromAudioSampleBuffer(buf, 0, buf.getNumSamples());
    return file;
}

PluginDoc mixer(const std::string& id, double volumeDb) {
    PluginDoc p;
    p.id = id;
    p.type = "studio_mixer";
    p.name = "studio_mixer";
    p.role = "audioFX";
    p.params = {{"Volume", volumeDb}};
    return p;
}

// One lane playing the tone through unity mixers, and more of them on the master list.
ProjectDoc song(const juce::File& tone) {
    ProjectDoc doc;
    doc.name = "live-insert";
    doc.tempo = 120.0;
    doc.sampleRate = (int)kRate;
    TrackDoc t;
    t.id = "lead";
    t.name = "lead";
    t.role = "regular";
    ClipDoc c;
    c.id = "tone@0";
    c.name = "tone";
    c.source = tone.getFullPathName().toStdString();
    c.length = 16.0;
    t.clips = {c};
    for (int i = 0; i < kTrackModules; ++i) t.plugins.push_back(mixer("lead:m" + std::to_string(i), 0.0));
    for (int i = 0; i < kMasterModules; ++i) doc.masterPlugins.push_back(mixer("master:m" + std::to_string(i), 0.0));
    doc.tracks = {t};
    return doc;
}

// The audio device a test drives itself; opened before any edit, so the first playback context has a rate.
te::HostedAudioDeviceInterface& openHostedDevice() {
    auto& engine = *te::Engine::getEngines().getFirst();
    auto& hosted = engine.getDeviceManager().getHostedAudioDeviceInterface();
    te::HostedAudioDeviceInterface::Parameters p;
    p.sampleRate = kRate;
    p.blockSize = kBlock;
    p.inputChannels = 0;
    p.outputChannels = 2;
    p.useMidiDevices = false;
    hosted.initialise(p);
    // The device's start is finished on the message thread, and it rebuilds every context it finds: done before any edit exists.
    pumpMessages(50);
    return hosted;
}

// Tracktion's first MIDI scan lands after the first build and clears every context's graph: played before it, the transport stops.
void settle() { pumpMessages(300); }

// `blocks` audio callbacks on a thread of their own, as a device makes them, while this thread runs the message loop.
void process(te::HostedAudioDeviceInterface& hosted, int blocks) {
    std::atomic<bool> done{false};
    std::thread audio([&] {
        juce::AudioBuffer<float> buf(2, kBlock);
        juce::MidiBuffer midi;
        for (int i = 0; i < blocks; ++i) {
            buf.clear();
            hosted.processBlock(buf, midi);
            std::this_thread::sleep_for(std::chrono::milliseconds(3));
        }
        done = true;
    });
    while (!done) pumpMessages(2);
    audio.join();
}

struct Bed {
    juce::File dir = bedRoot().getChildFile("song");
    Bed() {
        dir.deleteRecursively();
        dir.createDirectory();
    }
    ~Bed() { dir.deleteRecursively(); }
};

// The song built, playing and heard: what every case below changes live.
struct Playing {
    Bed bed;
    EngineHost host;
    te::HostedAudioDeviceInterface& hosted = openHostedDevice();
    ProjectDoc doc = song(writeTone(bed.dir));
    Playing() {
        host.applyFull("k7:a", doc, "");
        settle();
        host.play("k7:a");
        process(hosted, 40);
        CHECK(host.trackLevelDb("k7:a", 0) > -20.0f);
    }
};

// A waveform tap asked for while the song plays receives the frames that pass its place.
void tapOnALongChainHearsAudio() {
    Playing p;
    p.host.enableWaveformTap("k7:a", "lead:m0", "output");
    process(p.hosted, 40);
    const auto drained = p.host.drainAllWaveformTaps("k7:a");
    const auto it = drained.find("lead:m0:output");
    CHECK(it != drained.end() && !it->second.empty());
}

// A module added to the live edit by the server's diff shapes the sound at once, not after a rebuild.
void moduleAddedToALongChainIsHeard() {
    Playing p;
    auto target = p.doc;
    target.tracks[0].plugins.push_back(mixer("lead:quiet", -60.0));
    ChangeList changes;
    Change added{ChangeKind::PluginAdded};
    added.trackId = "lead";
    added.plugin = target.tracks[0].plugins.back();
    changes.changes.push_back(added);
    p.host.apply("k7:a", target, changes, "");
    process(p.hosted, 20);
    p.host.trackLevelDb("k7:a", 0);   // reading clears: the blocks from before the insert go
    process(p.hosted, 20);
    CHECK(p.host.trackLevelDb("k7:a", 0) < -40.0f);
}

// The broadcast tap goes on the master list after the master chain, its gain and its meter, and hears the song.
void broadcastAfterALongMasterChainHearsAudio() {
    Playing p;
    CHECK(p.host.masterLevelDb("k7:a") > -20.0f);
    p.host.enableBroadcast("k7:a", true);
    process(p.hosted, 40);
    CHECK(p.host.drainBroadcast("k7:a", 1 << 16).frames > 0);
}

}  // namespace

int main(int argc, char** argv) {
    // The engine's Settings.xml in the bed: the hosted device is SAVED, and must never land where a real engine reads it.
    if (std::getenv("K7_SETTINGS_DIR") == nullptr)
        setenv("K7_SETTINGS_DIR", bedRoot().getChildFile("settings").getFullPathName().toRawUTF8(), 1);
    initSettingsDir(argc, argv);
    juce::ScopedJuceInitialiser_GUI juce;
    RUN(tapOnALongChainHearsAudio);
    RUN(moduleAddedToALongChainIsHeard);
    RUN(broadcastAfterALongMasterChainHearsAudio);
    TEST_MAIN_END();
}
