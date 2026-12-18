# Investigate a conversation

A person reading a summary should be able to check what was said, distinguish it from an interpretation and correct either the interpretation or an attribution. This is an opt-in, single-device investigation on the private demo reader. Opening the transcript never starts a study.

## Start with the source

1. Read the short exchange and its setting. **Full transcript** opens the recording from the beginning. **Read in context** highlights the quoted lines in the complete transcript. Editorial speaker suggestions are labeled as inferred. The underlying source stays unaltered.
2. **Examine this exchange** opens a question. Switch between timestamps and compare the two readings. Look for the observation that would distinguish them. A speaker's silence or change of subject is weak evidence of their intentions.
3. To explore an issue the editor missed, open **Transcript**. Search for a phrase or choose the timestamps of the first and last lines. **Ask a question** creates a new issue with that citation. **Cite this passage** adds it to an existing question.
4. **Add a correction** identifies the part in dispute. **Add a source** accepts a title, locator, URL, pasted text and the reader's reason for including it. Distinguish evidence in favor, counterevidence, additional context and proposed corrections. A manual reference makes no claim about the authenticity of the source.
5. **Review contribution** appends a decision with a reason. A locally accepted correction appears beside the original account. A later dispute or reopening changes that display and preserves both decisions. No decision establishes a participant's views or changes the underlying argument workspace.
6. **History** shows earlier changes and exports a private JSON copy. Keep a separate copy of the latest receipt. The export includes the transcript, questions, reasoning and sources. Treat it as sensitive.

## Enable a private case

Use the [practice demo setup](README.md#run-an-exercise). Set these two additional variables on the **reader** before launch.

```sh
export EPIST_INQUIRY="$PRIVATE/case.json"
export EPIST_INQUIRY_DB="$PRIVATE/inquiry.sqlite"
```

The private case becomes the reader's root at `/inquiry`. Earlier exercises remain at `/practice`. To link a separate, matching read-only Workbench preview, set `EPIST_INQUIRY_URL=http://127.0.0.1:8112/inquiry` on the preview. Neither the human nor simulation study allows this configuration.

Use a UTF-8 transcript with one `[hh:mm:ss] text` entry per line in time order. Duplicate timestamps are allowed. The guide is a separate, private JSON file. The [synthetic fixture](../../tests/test_inquiry.py) gives a complete example.

| Field | Meaning |
|---|---|
| `title`, `introduction`, `caution` | Situate the people, problem and limits of the record. |
| `source` | Title, local path relative to the guide or absolute, and SHA-256 of the original bytes. The path stays on the server. |
| `issues[]` | Stable id, short title, question, reading, alternative, crux and cited passages. An optional public search suggestion should contain no private names or quotations. |
| `passages[]` | Inclusive, one-based start and end line numbers, label and editorial note. An optional ordered list of `turns` has a start line and inferred speaker for each turn. It begins at the passage start. |

The first passage of the first issue introduces the investigation. When it contains multiple inferred turns, its first two turns form the preview. An empty issue list allows a reader to start with the full transcript.

## Search and disclosure

**Find sources with AI** previews an editable query. Only pressing **Send query and search** requests a public web search. The [search adapter](../../epist/inquiry_search.py) uses the local Codex CLI signed in with ChatGPT. The reader supplies only the reviewed query from this investigation. Never include confidential details in it.

The CLI must be on the local PATH and its default file store must report a ChatGPT sign-in. The reader checks before each search, launches a read-only ephemeral session in an empty directory, requires the ChatGPT login method, ignores user configuration and excludes API keys, workspace variables and alternate providers. Search stops on a failed check, unsupported CLI flag, timeout or usage error. Manual references remain available. The application never retries through an API key. Account limits and any account-level credit settings remain under the user's control. See [Codex authentication](https://developers.openai.com/codex/auth) and [configuration](https://developers.openai.com/codex/config-reference).

The summary is temporary. The adapter accepts links only when the completed CLI turn records a web search and a matching page-open action. These events do not establish that a page was accessible or supports the interpretation. Inspect the link before choosing it. Save the relevant excerpt separately from the AI suggestion. The record retains the source title, URL, search client, public query and time alongside the reader's own contribution. The CLI chooses the model, so the provenance field identifies the known client and login method. The server checks a per-process receipt before recording AI provenance. Repeat the search if the server restarts before saving.

## Trust and retention

The [journal](../../epist/inquiry.py) pins the source and editorial projection by digest. Question, note and review events are replayed in order. Each event carries the previous digest, actor channel and server timestamp. An unexpected head rejects a stale save. A changed source or guide requires a new edition and separate log. Retain the original files for replay. There is no automatic rebase, upstream publication, identity verification or merge with the belief library.

Keep the server on loopback with restricted file permissions. Anyone able to use the local reader can access this case and append as the same local channel unless the existing Workbench token is configured. Hashes detect changes against an independent receipt. They do not authenticate a person. For separately attributed decisions see [peer review](../../PEER_REVIEW.md).

## Regression checks

Run `source ~/python/global/bin/activate`, `make build` and `make test` from Workbench. The [route checks](../../tests/test_inquiry_routes.py) cover opt-in access, origin enforcement, conflicts, source selection and forged metadata. [Search tests](../../tests/test_inquiry_search.py) use offline provider fixtures. Browser acceptance should compare every excerpt with the source, create a reader question from a new range, record opposing reviews and check replay and export on phone and desktop. Keep all such writes in temporary stores.
