---
description: "TripBuddy 私有管理台外壳：内嵌独立管理后台与它的 tbAdmin Remote。"
kind: "package"
---

# @tripbuddy/tb-admin

[English](README.md) | 中文

## 概述

TripBuddy fork 的私有管理台外壳：Host 服务读取桌面登录写入的会话文件并应答 `tbAdmin` Remote 命名空间，Web 面板在桌面端内嵌独立管理后台。全部管理流程与权限界面都由被嵌入的后台自己承担。

## 目录

- [使用本包](#使用本包)
- [实现说明](#实现说明)
- [模型体验](#模型体验)
- [已知限制与后续工作](#已知限制与后续工作)
- [开发备注](#开发备注)

-----

<a id="使用本包"></a>
## 使用本包

从 TripBuddy 插件市场安装本包并登录桌面端。Web 侧边栏出现 **TripBuddy 管理**：显示登录账号，并在配置的 `embedUrl` 处内嵌独立管理后台。未登录的会话只看到提示，不嵌入后台。

TripBuddy 桌面 profile 为每个用户组合本包；市场索引把它标记为 `adminOnly`，只有管理员账号能看到安装入口。

-----

<a id="实现说明"></a>
## 实现说明

<details>
<summary>维护者细节——点击展开</summary>

`cordis.patch.yml` 的组合行以 `config: {}` 插入服务，`Config` 默认值因此生效：`sessionFile: 'registry-auth.json'` 在 profile 上下文存在时相对 profile 目录解析，`embedUrl` 指向独立后台。Host 半场（`src/index.ts`）继承 `TypertRemoteService`，Gateway 从类上发现 `tbAdmin` 命名空间；`session` 报告存储账号（不带令牌）和嵌入地址，不发任何后端请求。浏览器半场通过 `slots.inject` 挂载侧边栏面板与主页面；页面每次挂载经 Remote face 读取一次会话，把后台渲染进无边框 `iframe`，刷新时保留已显示的会话。

</details>

-----

<a id="模型体验"></a>
## 模型体验

无：本包不增加工具、提示词或模型可见输入，纯用户面板。

#### KV 缓存影响

无：模型请求前缀不变。

## 已知限制与后续工作

- 面板不向被嵌入的后台传递凭证：一次性握手码落地之前，后台依赖自己的登录。
- 默认 `embedUrl` 指向开发服务器（`http://localhost:5173/`）；部署时必须配置 profile 行。
- 后台加载失败时只显示浏览器自身的 iframe 失败；面板对嵌入传输没有错误界面。

-----

<a id="开发备注"></a>
### 开发备注

<details>
<summary>维护者细节——点击展开</summary>

本包只存在于 DSH fork；上游 DeepSeek Harness 不携带。它发布到 TripBuddy 私有注册表而非 npm，市场索引把它标记为 `adminOnly`。

</details>
