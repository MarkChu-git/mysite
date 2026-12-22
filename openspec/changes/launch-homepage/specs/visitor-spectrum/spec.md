# Spec Delta

## Purpose

访客留下一个波长，所有人合成一条光谱。不收集文字和可识别身份的信息。这项能力有独立的验收标准，并由带编号的场景逐条对应到自动化测试。

## ADDED Requirements

### Requirement: 留下波长

系统 MUST 接受 380 至 700 的整数波长，同一访客同一天 MUST 只计一次，再次提交 MUST 更新原来的选择。

#### Scenario: LIGHT-01 首次留下

- **WHEN** 提交有效波长
- **THEN** 光谱总数加一

#### Scenario: LIGHT-02 同一天再次提交

- **WHEN** 同一访客当天提交另一个波长
- **THEN** 总数不变，选择被更新

#### Scenario: LIGHT-03 无效波长

- **WHEN** 提交越界、非整数或非数字
- **THEN** 返回 400，数据不变

#### Scenario: LIGHT-04 过于频繁

- **WHEN** 短时间内多次提交超过限额
- **THEN** 返回 429，数据不变

### Requirement: 并发与重试安全

无论请求怎样并发、重试、丢失响应或跨越午夜，光谱总数 MUST 始终等于「每位访客每天最多一次」的提交数。

#### Scenario: LIGHT-08 并发提交

- **WHEN** 同一访客同时提交多个波长，且数据库语句以任意顺序交错
- **THEN** 只计一次，光谱中保留的是其中某一次的完整结果

#### Scenario: LIGHT-09 响应丢失后重试

- **WHEN** 提交已经写入但响应丢失，页面再次提交
- **THEN** 总数不变，页面最终显示已保存

### Requirement: 隐私

系统 MUST NOT 保存 IP 或任何可跨天关联访客的信息。

#### Scenario: LIGHT-05 不落库

- **WHEN** 检查提交后的数据库
- **THEN** 找不到 IP，去重键随日期变化

#### Scenario: LIGHT-06 定期清除

- **WHEN** 超过两天的盐与去重键
- **THEN** 被删除，光谱总数保留

### Requirement: 失败可恢复

接口不可用时页面 MUST 保持可用并说明情况。

#### Scenario: LIGHT-07 提交失败

- **WHEN** 接口返回错误或断网
- **THEN** 撤销乐观更新，说明没有保存，并允许重试
