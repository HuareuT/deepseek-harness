---
description: "dsh Web 客户端的 TripBuddy 桌面端账号启动器：侧边栏身份行、账号菜单与退出登录确认。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-tripbuddy-account

[English](README.md) | 中文

## 概要

TripBuddy 桌面外壳通过 `window.dshDesktop.account` 预加载桥暴露已登录的企业身份。本包在 TripBuddy 组合中注册侧边栏 `settings.launcher` 座位：一个显示账号首字母与名称的启动行、带“设置”与“退出登录”的菜单，以及退出登录确认对话框。在桌面外壳之外，或身份尚未解析时，启动器不渲染任何内容，把座位留给其他注册者。

## 目录

- [使用本包](#使用本包)
- [理解实现](#理解实现)
- [延伸阅读](#延伸阅读)
- [Model Experience](#model-experience)
- [已知限制与遗留事项](#已知限制与遗留事项)

-----

<a id="使用本包"></a>
## 使用本包

启动器占据侧边栏的 `settings.launcher` 插槽——与 `ui-settings-account` 在公共组合中使用的座位相同，TripBuddy 的 `cordis.yml` 只取其一。桌面身份仍在加载时，组件渲染 null，侧边栏布局保持完整而不显示启动行。桌面没有登录时，该行显示中性的“更多”按钮，菜单仅提供设置；已登录的行显示账号首字母与名称。

退出登录先请求确认。请求执行期间对话框禁用其操作；桥拒绝时显示可重试的失败提示。退出成功后桌面清除记住的身份并返回登录窗口。菜单的“设置”项先聚焦启动器再打开设置面板，保持键盘操作流。

<a id="理解实现"></a>
## 理解实现

<details>
<summary>实现内部 — 点击展开</summary>

插件声明 `inject: ['slots', 'locale']`，注册 `tripbuddy.account` 语言命名空间，覆盖八个内置语种的词典。组件挂载时通过 `window.dshDesktop.account.who()` 读取身份并订阅 `account.subscribe()`；桌面在每次提交（登录、退出登录）后发布，启动器随之刷新，无需重新挂载。

`bridge.ts` 是预加载表面的唯一读取点；测试通过同一模块接缝注入。启动器镜像 `ui-settings-account` 的行几何（宽侧栏 44px 行、窄栏 36px 方块、未登录 32px 行），复用共享的 `Menu`、`Button`、`Modal` 原语与 `--dsw-*` 令牌。

</details>

-----

<a id="延伸阅读"></a>
## 延伸阅读

- [ui-settings](../ui-settings/README.md) — 拥有本包注册的 `settings.launcher` 插槽。
- [ui-settings-account](../ui-settings-account/README.md) — 本包镜像其行几何的公共组合启动器。
- [desktop app](../../../apps/desktop/README.md) — 应答 `who()` 与 `signOut()` 并发布身份提交的预加载桥。

-----

<a id="model-experience"></a>
## Model Experience

无；启动器仅为用户可见的界面元素。

#### KV Cache effect

无影响；不改变任何模型可见表面。

## 已知限制与遗留事项

<a id="已知限制与遗留事项"></a>

- **身份仅在挂载时读取一次** — 桌面没有订阅通道；挂载之后发生的登录要等窗口下次重载才会显示。
- **退出失败只报告、不自动重试** — 桥拒绝调用时对话框保持打开并显示失败文案，重试是用户的第二次点击。
