# Spec Delta

## Purpose

贯穿全站的语言、导航、无障碍、性能、安全与分享信息。这项能力有独立的验收标准，并由带编号的场景逐条对应到自动化测试。

## ADDED Requirements

### Requirement: 双语

系统 MUST 在 `/` 提供英文、在 `/zh` 提供中文，两者内容一一对应。

#### Scenario: SHELL-01 语言标记

- **WHEN** 打开任一语言版本
- **THEN** `lang` 正确，并互相用 `hreflang` 指向

#### Scenario: SHELL-02 没有遗漏

- **WHEN** 比较两种语言的文案
- **THEN** 键完全一致，没有空白或未翻译的内容

#### Scenario: SHELL-03 切换语言保留状态

- **WHEN** 在带有管道参数的页面切换语言
- **THEN** 参数保留

### Requirement: 无障碍

系统 MUST 达到 WCAG 2.2 AA，并 MUST 可以只用键盘完成所有操作。

#### Scenario: SHELL-04 自动检查

- **WHEN** 用 axe 检查所有页面与主要状态
- **THEN** 没有违规

#### Scenario: SHELL-05 只用键盘

- **WHEN** 从头按 Tab 到尾
- **THEN** 每个可操作元素都能到达，焦点清晰可见

#### Scenario: SHELL-06 放大与窄屏

- **WHEN** 宽 320px 或放大到 200%
- **THEN** 没有横向滚动，没有内容被遮挡

### Requirement: 快

系统 MUST 先显示文字再加载图形，并 MUST 遵守体积预算。

#### Scenario: SHELL-07 首包预算

- **WHEN** 构建产物
- **THEN** 首页首包 JS 不超过 220 KB（gzip），图形代码不在首包

#### Scenario: SHELL-08 布局稳定

- **WHEN** 首页加载到图形出现
- **THEN** 累计布局偏移小于 0.02

### Requirement: 安全

每个响应 MUST 带有严格的安全响应头，脚本 MUST 受内容安全策略约束。

#### Scenario: SHELL-09 响应头

- **WHEN** 请求任一页面或接口
- **THEN** 带有 CSP、HSTS、nosniff、Referrer-Policy、Permissions-Policy，且不允许被嵌入

#### Scenario: SHELL-10 策略可用

- **WHEN** 在 CSP 生效时使用全部功能
- **THEN** 没有策略违规

### Requirement: 分享与检索

系统 MUST 提供标题、描述、分享图、规范链接、站点地图与结构化数据。

#### Scenario: SHELL-11 分享信息

- **WHEN** 抓取任一页面
- **THEN** 上述信息齐全，分享图可访问

#### Scenario: SHELL-12 不存在的页面

- **WHEN** 访问不存在的地址
- **THEN** 返回 404 并提供回到首页的链接

### Requirement: 只公开已公开的信息

构建产物 MUST NOT 包含未获确认的个人信息。

#### Scenario: SHELL-13 隐私检查

- **WHEN** 扫描源码与产物
- **THEN** 没有手机号和未获确认的信息
