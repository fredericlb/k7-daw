# Keep a workspace in git

A workspace can be a git repository, so a second computer, a collaborator or a backup can have it. Three words say what you do:
**Set up sync** joins the workspace to a repository, **Save** records your work and sends it to the host (GitHub, GitLab, Gitea,
your own server), and **Update** brings in what your other devices and collaborators saved. You decide when a Save happens;
what reaches the main branch is only what you saved.

## Auto-save

Once sync is set up, k7 also keeps your unsaved work on a branch of your own on the host, `k7/autosave/…` (named after your
GitHub or Forgejo account, or after your email on another host). It writes there 20 seconds after you stop editing, when you go
back to the projects, and when you close or leave the app. Your other devices pick it up when you open the workspace there, so
you can go on where you left off, and nothing is lost if a computer dies. The Export panel's **Save** row says when the last
auto-save was. **Save** then puts everything into one entry on the main branch, and your auto-save branch starts again from it.

## What you need

- the **ssh address** of a repository, such as `git@git.example.org:me/songs.git`; k7 syncs over SSH only, so an `https://` address
  is refused at once, and there is no token, no password and no pasted key to give;
- the public key of **this device**: k7 makes it for you the first time you open **Sync settings** and shows it with a **Copy**
  button. Add that line to the host, as a deploy key of the repository (with write access) or among your account's SSH keys. The
  key is the same for every workspace and stays on this device (on an Apple device it is shared with your others through iCloud
  Keychain);
- a host that stores **large files** (git LFS) if the workspace holds audio: GitHub, GitLab and Gitea do. A host without it
  refuses the save with a sentence, and nothing is sent.

The private key never leaves the device and is never written in the workspace or in the repository.

The first time k7 meets an ssh server it shows the server's key fingerprint and waits: check it against what your host publishes,
then press **Trust this server**. If the key of a server you trusted later changes, k7 warns you with both fingerprints and does
not go on. If the host's owner confirms the change, press **Forget the old key**: the next try shows the new fingerprint for you
to trust.

## Sign in with GitHub

On GitHub you do not copy a key or type an address. Open **Settings, Services** and press **Sign in with GitHub**: k7 shows a
short code, you type it on github.com (the **Open github.com/login/device** button takes you there) and allow k7 to use your
repositories, and k7 adds this device's key to your GitHub account and trusts GitHub's server key for you. From then on **Sync
settings** and **Clone** open on your list of repositories; the ones marked as k7 workspaces come first, and in Sync settings
**New repository** makes one (private unless you say otherwise). Without the sign-in, those pages show the address form.

Files still travel over SSH with the device's key; the sign-in only talks to GitHub's website. It stays on this device (on
Apple devices it is shared with your others through iCloud Keychain). **Settings, Services** shows the account
and **Sign out**, which removes the sign-in but leaves the key on your GitHub account (it is this device's git access; remove it
at github.com/settings/keys). **Another host…** is the address form described above, for any other host.

## Your own Forgejo server

A Forgejo server (your own, or a friend's) signs in like GitHub, once registered. Open **Settings, Services** and press
**Add a Forgejo server**:

1. Type the server's address and press **Check**. k7 reads the Forgejo version, says whether large files (LFS) are on (if they
   are off, audio files will not sync) and whether the server's own web address answers.
2. On the server open **Settings, Applications, OAuth2 applications** and create an application: paste the two addresses k7 shows
   (each has a **Copy** button) as redirect URIs and leave **Confidential client** unticked. Copy its Client ID into k7 and press
   **Add server**. If the server's ssh host or port differ from its web address, open **SSH host and port, if different** first.
3. Press **Sign in** on the server's section: k7 gives you a button that opens the server in a new browser tab, where you allow
   k7. The tab says it can be closed and k7 shows who is signed in. k7 adds this device's key to your account on the server.

**Sync settings** and **Clone** then open on one list of repositories per account you signed in to, GitHub's and each server's,
with **Another host…** beside them. If a server ends the sign-in (another device signed in, or you revoked k7 there), its section
says **Sign in again**. **Remove** forgets the server and its sign-in on this device; the key stays on the server, where you can
delete it.

## Set up sync

1. On the projects page, press **Set up sync** on the workspace's card, or open its **⋮** menu and choose **Sync settings…**.
2. Pick a repository from your account, or choose **Other host**, paste the ssh address, add the key shown to your host and
   press **Connect**.

The first contact proves the address and the key. The workspace's card now shows whether it is up to date, with **Save** and
**Update** when there is something to send or to bring in.

## Clone a repository

1. On the projects page open the **+** menu and choose **Clone from git**.
2. Pick a repository, or give the workspace a name and the ssh address, then press **Clone**.

The repository comes down as a new workspace, large files included.

## Save and Update

| you see | what to press |
|---|---|
| files changed | **Save**: one press records everything and sends it; a message says each step |
| work saved here and not sent | **Save** sends it |
| **Update first** | the host has changes you lack: press **Update**, then **Save** again |
| something to bring in | **Update** |
| **Save first** | you changed files since your last save: save them, then update |

Inside a project, both are rows of the **Export** panel. Your name and email sign your saves; k7 asks for them once, and they live
in Settings, under General.

## When both sides changed the same thing

An update that cannot join the two sides opens the **Conflict** screen. It lists the conflicts, each marked **To choose** until
you pick: the key of the song that changed, or the lines of a text, with your side and theirs. Choose **Keep mine** or **Keep
theirs**, then **Next conflict**; **Keep both** appears where it makes sense, for an item added under the same name on both sides
(theirs is named after its author) and for a file that cannot be merged (theirs is saved beside it). A file one side removed and
the other changed is kept or removed. When every conflict has a choice press **Finish merge**. **Abort the merge** leaves the
workspace exactly as it was.

While a merge waits the editors are read-only and the music still plays.

## History

The History panel lists **Edits**, what you did on this device, **Workspace**, the synced edits, and **Saves**, what the
repository holds.
