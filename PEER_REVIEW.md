# Private peer review

Use a room to find out whether a second reader can catch a mistake, explain a correction and leave enough evidence for someone else to check it. The [study reader](KNOWLEDGE_TRANSFER.md) stays separate. Opening a room records no study observation. Keep people who saw the correction out of an experiment that requires unfamiliar readers.

## Run on one computer

From the Workbench checkout, use an existing [private guide and frozen workspace](KNOWLEDGE_TRANSFER.md#author-a-guide). Choose a new database in a private directory outside the checkout and the library. Install the project dependencies and frontend packages first. The browser needs Web Crypto Ed25519 and IndexedDB on a secure origin such as loopback.

```sh
source ~/python/global/bin/activate
umask 077
export PRIVATE="$HOME/private-reader"
export EPISTEMIC_BRANCH=dev EPIST_WORKSPACES="$PRIVATE/workspaces"
export EPIST_LESSON="$PRIVATE/guides/trails.json"
export EPIST_PEER_DB="$PRIVATE/review/room.sqlite" EPIST_PEER_MODE=private
make build
python -m epist.peer invite participant
python -m epist.peer invite participant
python -m epist.peer invite observer
python -m uvicorn web.peer:create_app --factory --host 127.0.0.1 --port 8115 --no-access-log
```

Each invite command prints a secret, single-use code. Keep it out of URLs, logs and git. Each reader uses their own browser profile at [the invitation page](http://127.0.0.1:8115/review). Tabs in a profile share the same key. Use one server process because read challenges are held in memory. Keep the same hostname and port across restarts. Retain the frozen inputs, database, adjacent `.operator` signing key and software revision privately. A changed edition or mode requires another room. If the server bearer token is configured it still applies.

For a practice room only, use a different DB, port and `EPIST_PEER_MODE=demo`. Anyone able to reach that local service can self-enroll. Use a disposable copy with no sensitive participant records. For a single matching guide, set `EPIST_REVIEW_URL` in the author preview to show a Peer review link in Learn. Keep participants away from the author interface and private files.

## Rehearse a change

1. **Proposer.** In Read investigation follow a conclusion to its recorded source. Choose Examine this claim and its history. Propose a correction, select the passage, explain the conflict and review the before and after examples. Sign the challenge. A proposal alone leaves the reading unchanged. Challenge this claim can record an objection without a replacement.
2. **Reviewer.** Refresh, pick the claim marked Awaiting review and inspect the passage, old wording, proposed wording and examples. Explain the decision. Accept updates the shared interpretation and worked outcomes. Dispute keeps the current explanation and both positions. An objection without a correction can remain open or be disputed.
3. **Observer.** Refresh and compare the current reading with Replay history → View original and each subsequent change. Check the author, cited passage, review reason and affected topics. Return to latest. The observer and all historical views are read-only. Access status and history downloads always use the latest record.
4. **Independent replay.** Save the full receipt shown under Replay history separately from the downloaded JSON. The export contains private text, public keys, invitation digests, exact signed messages and server timestamps. It excludes invitation codes, private keys and assessment fields. Verify against the saved receipt on a separate copy of the code. Protect the reconstructed output too.

```sh
python -m epist.peer verify "$PRIVATE/history.json" --head "$SAVED_RECEIPT" > "$PRIVATE/replayed.json"
```

Use `python -m epist.peer status` with the room environment to obtain full actor IDs. To end access use `python -m epist.peer revoke "$ACTOR_ID"`. Revocation blocks new reads and signatures and prevents accepting that author's outstanding proposals. Existing contributions remain visible. Already downloaded material cannot be recalled. Losing a browser profile loses its key. Revoke it and issue a new invitation under a new pseudonym.

## What changes

- [The log](epist/peer_log.py) binds the room to a frozen learner projection, mode and operator public key. Invitations and revocations are signed locally. The browser signs exact UTF-8 JSON with the room, prior receipt, protocol, public key and action. A transaction checks each signature, role and predecessor before accepting a change. A stale writer must refresh. Reads require a fresh one-use nonce and current membership.
- [The derived view](epist/peer_review.py) pins the claim version and citation to a specific reading step. One different active participant can issue the decision. Competing proposals about an older version become stale. Earlier objections, disputes and decisions remain inspectable. The accepted text and example outcomes come from the proposal. The smallest distinguishing example set is recalculated from those outcomes. Follow-on topics are identified by prerequisite links for manual rechecking. The software cannot establish that a proposal is true or all consequences have been updated.
- The original claim, evidence, owner decision, library and frozen study edition remain unchanged. There is no automatic publication, promotion or synchronization. Replay checks edits and detects truncation against an independently kept receipt. There is no independent witness, trusted time source or automatic backup. The operator and local computer must be trusted to serve the application and protect its files. This small-room implementation replays the log for each request.

## Identity and limits

Workbench owner review uses an author channel. A participant's pseudonym derives from a key generated in their browser profile. The private key is stored as a non-exportable Web Crypto key. Distinct keys establish separate signing authority. One person could control several profiles. Check participant independence separately.

Braid's browser implementation already uses Ed25519, digest-linked records and signed replies. Its exchange format omits parts of the investigation and its upload path sends data off the machine. This room uses those signing concepts locally with its own protocol. It is not a Braid exchange or a KERI identity. The existing Veridian pilot checks credentials, issuer, schema, holder and status, with key-event and witness checks for verified membership. Before any cross-device rollout, decide which membership claim is needed and how to verify current key state, revocation and recovery. No wallet or external identity service is contacted here.

## Regression checks

Run `make build` and `python -m pytest -q tests/test_peer_log.py tests/test_peer_review.py tests/test_peer_routes.py`. The tests use synthetic investigations and temporary databases. They cover forged, replayed, stale and simultaneous changes, ambiguous citations, role separation, self-review, revocation, history tampering and isolation from grading and author APIs. For browser acceptance, repeat the three-profile rehearsal on a disposable copy, include a narrow screen and verify the export independently. Record any human use separately from automated rehearsals.
