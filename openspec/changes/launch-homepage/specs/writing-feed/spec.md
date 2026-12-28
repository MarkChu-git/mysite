# Spec Delta

## Purpose

从博客读取最新文章，供以后使用；首页目前只有通往博客的链接，不显示文章。这项能力有独立的验收标准，并由带编号的场景逐条对应到自动化测试。

## ADDED Requirements

### Requirement: 最新文章

接口 MUST 给出博客最近的文章，按发布时间倒序，最多三篇。

#### Scenario: WRITE-01 正常读取

- **WHEN** 博客返回有效 RSS
- **THEN** 得到最多三篇，链接都指向博客

#### Scenario: WRITE-02 内容不可信

- **WHEN** RSS 含脚本、非 https 链接或缺字段的条目
- **THEN** 丢弃该条目，不执行也不渲染标记

### Requirement: 容错

系统 MUST 限时、重试并缓存读取。导航、第一段话和页尾 MUST 始终通往博客。

#### Scenario: WRITE-03 博客很慢或出错

- **WHEN** 读取超时或持续返回 5xx
- **THEN** 在时限内结束，首页不受影响

#### Scenario: WRITE-05 博客没有订阅源

- **WHEN** 博客对订阅地址返回 404
- **THEN** 接口返回空列表而不是错误；之前读到过文章时继续给出那些文章

#### Scenario: WRITE-04 缓存

- **WHEN** 短时间内多次请求
- **THEN** 只向博客请求一次
