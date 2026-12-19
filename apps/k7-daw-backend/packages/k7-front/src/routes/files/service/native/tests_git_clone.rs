//! tests_git_clone.rs — a clone in the background: the answer comes before the workspace, the job is listed to its end,
//! a first refusal is still the form's, and another account never sees the job.

use serde_json::{Value, json};

use super::git::Kind;
use super::tests_git::{Dev, ask, bare, device, post};

async fn jobs(d: &Dev) -> Vec<Value> {
    let (s, v, _) = ask(d, Kind::CloneJobs, "GET", "/git/clone", None).await;
    assert_eq!(s, 200, "{v}");
    v["jobs"].as_array().cloned().unwrap_or_default()
}

async fn until_ended(d: &Dev, name: &str) -> Value {
    for _ in 0..200 {
        let found = jobs(d).await.into_iter().find(|j| j["name"] == name);
        if let Some(j) = found.filter(|j| j["state"] == "done" || j["state"] == "failed") {
            return j;
        }
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    }
    panic!("the clone of {name} never ended");
}

#[tokio::test(flavor = "multi_thread")]
async fn a_background_clone_answers_at_once_and_is_listed_until_it_lands() {
    let (a, b, c) = (device("cl-a"), device("cl-b"), device("cl-c"));
    let remote = a.dir.join("bare.git");
    bare(&remote);
    let src = a.dir.join("src");
    let repo = git2::Repository::init(&src).unwrap();
    std::fs::write(src.join("song.k7x"), "a: 1\n").unwrap();
    let mut idx = repo.index().unwrap();
    idx.add_path(std::path::Path::new("song.k7x")).unwrap();
    let tree = repo.find_tree(idx.write_tree().unwrap()).unwrap();
    let sig = git2::Signature::now("t", "t@t").unwrap();
    repo.commit(Some("refs/heads/main"), &sig, &sig, "one", &tree, &[])
        .unwrap();
    repo.remote("origin", &format!("file://{}", remote.display()))
        .unwrap()
        .push(&["refs/heads/main:refs/heads/main"], None)
        .unwrap();
    let url = format!("file://{}", remote.display());

    let (s, v, _) = post(
        &b,
        Kind::Clone,
        "/git/clone",
        json!({ "url": url, "name": "copy", "background": true }),
    )
    .await;
    assert_eq!(s, 200, "{v}");
    assert_eq!(v["job"]["name"], "copy");
    let end = until_ended(&b, "copy").await;
    assert_eq!(end["state"], "done", "{end}");
    assert_eq!(end["attempt"], 1);
    assert_eq!(
        std::fs::read_to_string(b.dir.join("workspace/copy/song.k7x")).unwrap(),
        "a: 1\n"
    );
    assert!(
        jobs(&c).await.is_empty(),
        "another account's clone is not listed"
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn a_background_clone_of_a_wrong_address_is_refused_by_the_request_itself() {
    let b = device("cl-bad");
    let (s, v, _) = post(
        &b,
        Kind::Clone,
        "/git/clone",
        json!({ "url": format!("file://{}", b.dir.join("nothing").display()), "name": "x", "background": true }),
    )
    .await;
    assert_ne!(s, 200, "{v}");
    assert!(v["code"].is_string(), "{v}");
    assert!(jobs(&b).await.is_empty(), "no job is left behind");
    assert!(!b.dir.join("workspace/x").exists());
}
