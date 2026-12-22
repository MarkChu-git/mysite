# Spec Delta

## Purpose

从现有博客读取最新文章，博客不可用时不影响主页。这项能力有独立的验收标准，并由带编号的场景逐条对应到自动化测试。

## ADDED Requirements

### Requirement: 最新文章

系统 MUST 显示博客最近的文章标题、日期与链接，按发布时间倒序，最多三篇。

#### Scenario: WRITE-01 正常读取

- **WHEN** 博客返回有效 RSS
- **THEN** 显示最多三篇，链接指向博客

#### Scenario: WRITE-02 内容不可信

- **WHEN** RSS 含脚本、非 https 链接或缺字段的条目
- **THEN** 丢弃该条目，不执行也不渲染标记

### Requirement: 容错

系统 MUST 限时、重试并缓存读取，失败时 MUST 退回到博客首页链接。

#### Scenario: WRITE-03 博客很慢或出错

- **WHEN** 读取超时或持续返回 5xx
- **THEN** 在时限内结束，显示博客首页链接

#### Scenario: WRITE-05 博客没有订阅源

- **WHEN** 博客对订阅地址返回 404（例如新版博客还没上线）
- **THEN** 接口返回空列表而不是错误，页面显示一句话和博客链接；之前读到过文章时继续显示那些文章

#### Scenario: WRITE-04 缓存

- **WHEN** 短时间内多次请求
- **THEN** 只向博客请求一次
