---
description: "TripBuddy desktop account launcher for the dsh web client: the sidebar identity row, its account menu, and the sign-out confirmation."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-tripbuddy-account

English | [中文](README.zh.md)

## Summary

The TripBuddy Desktop shell exposes the signed-in enterprise identity through the `window.dshDesktop.account` preload bridge. This package registers the sidebar `settings.launcher` seat in the TripBuddy composition: a launcher row showing the account's initial and name, a menu with Settings and Sign out, and a sign-out confirmation dialog. Outside the desktop shell, or before the identity resolves, the launcher renders nothing and leaves the seat to other registrants.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## Use this package

The launcher occupies the sidebar's `settings.launcher` slot, the same seat `ui-settings-account` uses in the public composition; the TripBuddy `cordis.yml` picks one. While the desktop identity is still loading, the component renders null — the sidebar keeps its layout without a launcher row. When the desktop holds no login, the row shows a neutral More button whose menu offers Settings only; a signed-in row shows the account's first initial and name.

Sign out asks for confirmation first. The dialog disables its actions while the request runs and reports a retryable failure when the bridge refuses; a successful sign-out clears the remembered identity and the desktop returns to its login window. The menu's Settings entry focuses the launcher and opens the settings panel, preserving keyboard flow.

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The plugin declares `inject: ['slots', 'locale']` and registers the `tripbuddy.account` locale namespace with dictionaries for the eight shipped languages. The component reads the identity on mount through `window.dshDesktop.account.who()` and subscribes to `account.subscribe()`; the desktop publishes each committed change (login, sign-out), so the launcher follows both without a remount.

`bridge.ts` is the single reader of the preload surface; tests inject it through the same module seam. The launcher mirrors `ui-settings-account`'s row geometry (44px wide row, 36px rail square, 32px signed-out row) and reuses the shared `Menu`, `Button`, and `Modal` primitives with `--dsw-*` tokens.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [ui-settings](../ui-settings/README.md) — owns the `settings.launcher` slot this package registers into.
- [ui-settings-account](../ui-settings-account/README.md) — the public-composition launcher whose row geometry this package mirrors.
- [desktop app](../../../apps/desktop/README.md) — the preload bridge that answers `who()` and `signOut()` and publishes identity commits.

-----

<a id="model-experience"></a>
## Model Experience

None; the launcher is user-visible chrome only.

#### KV Cache effect

No effect; no model-visible surface changes.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **The identity is read once on mount** — the desktop holds no subscription channel; a login that happens after this window mounts appears after the next window reload.
- **Sign-out failure is reported, not retried** — a refused bridge call leaves the dialog open with the failure copy; the retry is the user's second click.
