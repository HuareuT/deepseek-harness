---
description: "TripBuddy's private admin console shell: the embedded standalone admin backend and its tbAdmin Remote."
kind: "package"
---

# @tripbuddy/tb-admin

English | [中文](README.zh.md)

## Summary

The TripBuddy fork's private admin console shell: a Host service that reads the desktop login's session file and answers the `tbAdmin` Remote namespace, and a Web panel that embeds the standalone TripBuddy admin backend inside the desktop. The embedded console owns every admin workflow and its permission screens.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Install the package from the TripBuddy plugin market and sign in to the desktop. **TripBuddy 管理** appears in the Web sidebar; it shows the signed-in account and embeds the standalone admin console at the configured `embedUrl`. Signed-out sessions see a hint instead of the console.

The TripBuddy desktop profile composes this package for every user; the market index marks it `adminOnly`, so only administrator accounts see the install entry.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Maintainer details — click to expand</summary>

The composition row in `cordis.patch.yml` inserts the service with `config: {}`, so the `Config` defaults apply: `sessionFile: 'registry-auth.json'` resolves against the profile directory when the profile context is present, and `embedUrl` points at the standalone console. The Host half (`src/index.ts`) extends `TypertRemoteService`, so the Gateway discovers the `tbAdmin` namespace from the class; `session` reports the stored account without its tokens plus the embed URL and makes no backend request. The browser half mounts the sidebar panel and the main page through `slots.inject`; the page loads the session through the Remote face once per mount and renders the console in a borderless `iframe`, keeping the last session on refresh.

</details>

-----

<a id="model-experience"></a>
## Model Experience

None: the package adds no tools, prompts, or model-visible input. It is a user-facing panel only.

#### KV Cache effect

None: no model request prefix changes.

## Known Limitations and Deferred Work

- The panel shares no credential with the embedded console: until a one-time handshake code lands, the console relies on its own sign-in.
- The default `embedUrl` targets the development server (`http://localhost:5173/`); deployments must configure the profile row.
- A console that fails to load shows the browser's own iframe failure; the panel has no error surface for embed transport.

-----

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Maintainer details — click to expand</summary>

The package lives in the DSH fork only; upstream DeepSeek Harness does not carry it. It publishes to the private TripBuddy registry, not npm, and the market index marks it `adminOnly`.

</details>
