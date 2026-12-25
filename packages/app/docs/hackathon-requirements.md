# Hackathon requirements

> Written for the hackathon entry of November 2026. [The pilot guide](../../edge-game/PILOT.md) describes the pilot as it is now.

Checked on **1 November 2026** against the [Codex x TwitchCon official rules](https://twitchcon-codex.devpost.com/rules) and the organizer's [30 October announcement](https://twitchcon-codex.devpost.com/updates/47341-final-weekend-make-your-project-come-alive). This checklist does not establish registration, accepted team invitations, judge access or submission status.

## Required entry

The rules require an interactive Twitch project built with Codex during the submission period. Entrants must check their eligibility and rights to submitted material. The entry needs:

- A working project and a description of its features and use of Codex.
- The main build thread's Codex session ID.
- A GitHub, GitLab or Bitbucket repository containing source, assets and run instructions. A private repository must be on GitHub or GitLab and shared with `testing@devpost.com`.
- A YouTube video showing the project running on Twitch and actual Codex build work.
- English materials, or English translations, and free testing access through the judging period.

These requirements come from the [official rules](https://twitchcon-codex.devpost.com/rules). The formal video guidance is under three minutes; the [30 October announcement](https://twitchcon-codex.devpost.com/updates/47341-final-weekend-make-your-project-come-alive) states a three-minute maximum and allows an unlisted video. Private videos are unsuitable. Keep the final cut under three minutes and verify that it plays while signed out.

## Dates and freeze

| Milestone | Time |
| --- | --- |
| Submission deadline | **2 November 2026, 14:00 Pacific / 22:00 UTC / 23:00 Europe/Zagreb** |
| Formal judging period ends | 15 November, 17:00 Pacific / 16 November, 01:00 UTC / 02:00 Europe/Zagreb |

The formal rules prohibit changing the submission after the deadline, apart from limited organizer-approved corrections. The [30 October announcement](https://twitchcon-codex.devpost.com/updates/47341-final-weekend-make-your-project-come-alive) adds: **“Don’t change your repo, video or links until winners are announced.”** It directs continued development into a copy of the repository. Preserve the submitted repository and its linked artifacts; a tag does not make subsequent changes to that same repository compliant with this instruction.

GitHub archiving is optional enforcement, not an event requirement. [Archiving makes a repository read-only](https://docs.github.com/en/repositories/archiving-a-github-repository/archiving-repositories), including its permissions. Finish the submitted revision and confirm judge access before choosing to archive; archiving does not grant access to a private repository.

## Baited access checklist

The project is in [Komediruzecki/baited](https://github.com/Komediruzecki/baited). Repository publication remains an owner decision. If it stays private for submission, verify the required judge access rather than treating the URL as sufficient.

The Cloudflare pilot has been tested live by the project owner on desktop and iOS, but it permits only two invited streamer channels. Its native Extension remains in Hosted Test. A judge is not automatically an allowed streamer or Extension tester. Arrange access or a hosted session, and provide the [credential-free local walkthrough](judge-walkthrough.md) as a self-run inspection path. Do not describe the Extension as approved for public installation.

Before the deadline:

1. Confirm the final source revision, licenses, required assets and runnable setup instructions. Preserve the recorded [build provenance](build-provenance.md).
2. Verify repository and hosted testing access from the judge's expected account, without sharing secrets. Keep access available through formal judging.
3. Check the final video, live links, Codex session ID and team invitations.
4. Submit the reviewed entry and verify **Submitted** on Devpost. A saved draft is not an entry, as the organizer's [final-weekend checklist](https://twitchcon-codex.devpost.com/updates/47341-final-weekend-make-your-project-come-alive) makes clear.
5. Freeze the submitted repository, video and links at the deadline. Continue later work in a separate copy.
