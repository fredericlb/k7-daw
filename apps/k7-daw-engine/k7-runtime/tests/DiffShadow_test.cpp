// DiffShadow_test.cpp — the C++ diff against the Rust one over the corpus both are held to: k7-runtime-server's
// fixtures/diff_corpus.json, written by its diff test. A case the two read differently fails here by name.
// JUCE-free: the model, the diff, the reader and the shadow compile straight in.

#include "DiffShadow.h"
#include "DocReader.h"
#include "test_harness.h"

#include <fstream>
#include <stdexcept>
#include <string>

using namespace studio;
using json = nlohmann::json;

namespace {

json corpus() {
    std::ifstream in(K7_DIFF_CORPUS);
    if (!in) throw std::runtime_error(std::string("no corpus at ") + K7_DIFF_CORPUS);
    return json::parse(in);
}

void every_case_of_the_corpus_agrees_with_the_server() {
    const auto cases = corpus();
    CHECK(cases.size() > 50);
    for (const auto& c : cases) {
        const auto mine = diff(readDoc(c.at("from")), readDoc(c.at("to")));
        const auto why = diffShadowMismatch(mine, c.at("changes"));
        if (!why.empty()) std::printf("  case %s: %s\n", c.at("name").get<std::string>().c_str(), why.c_str());
        CHECK(why.empty());
    }
}

// The comparison itself: a list that differs in any one thing is named, so a shadow that never fails is caught.
void a_list_that_differs_is_a_mismatch() {
    const auto cases = corpus();
    const auto& c = *std::find_if(cases.begin(), cases.end(), [](const json& j) { return j.at("name") == "param_drift"; });
    const auto mine = diff(readDoc(c.at("from")), readDoc(c.at("to")));
    CHECK(diffShadowMismatch(mine, c.at("changes")).empty());
    auto value = c.at("changes");
    value["changes"][0]["paramValue"] = 0.81;
    CHECK(!diffShadowMismatch(mine, value).empty());
    auto verdict = c.at("changes");
    verdict["fullRebuild"] = true;
    CHECK(!diffShadowMismatch(mine, verdict).empty());
    auto shorter = c.at("changes");
    shorter["changes"] = json::array();
    CHECK(!diffShadowMismatch(mine, shorter).empty());
}

}  // namespace

int main() {
    RUN(every_case_of_the_corpus_agrees_with_the_server);
    RUN(a_list_that_differs_is_a_mismatch);
    TEST_MAIN_END();
}
