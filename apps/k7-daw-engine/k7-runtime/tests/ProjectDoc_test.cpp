// ProjectDoc_test.cpp — the model's own rules, with no audio device and no Tracktion: ProjectDoc.cpp compiles
// straight in. The diff's cases are the server's (apps/k7-daw-backend/packages/k7-runtime-server/tests/all/diff.rs).

#include "ProjectDoc.h"
#include "test_harness.h"

using namespace studio;

namespace {

ClipDoc mkClip(std::string id, double start) {
    ClipDoc c;
    c.id = std::move(id);
    c.source = "take.wav";
    c.start = start;
    return c;
}

// Two placements of ONE material must not share an engine clip name, since that is how a clip is found again — docs/clipIdentity.md.
void clip_name_is_the_placement_not_the_material() {
    ClipDoc a = mkClip("riff@0", 0.0);
    ClipDoc b = mkClip("riff@16", 16.0);
    a.name = "riff";  // the MATERIAL — deliberately the same on both
    b.name = "riff";

    CHECK(clipNameFor(a) != clipNameFor(b));
    CHECK(clipNameFor(a) == "riff@0");
    CHECK(clipNameFor(b) == "riff@16");

    // The fallback, for a document with no id at all — which the compiler never emits.
    ClipDoc noId = a;
    noId.id.clear();
    CHECK(clipNameFor(noId) == "riff");
}

}  // namespace

int main() {
    RUN(clip_name_is_the_placement_not_the_material);
    TEST_MAIN_END();
}
