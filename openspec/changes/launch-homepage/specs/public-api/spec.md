# Spec Delta

## Purpose

对外接口有唯一契约，文档与校验都由契约生成，改动不会悄悄破坏使用者。这项能力有独立的验收标准，并由带编号的场景逐条对应到自动化测试。

## ADDED Requirements

### Requirement: 契约

每个接口 MUST 由同一份契约定义，并 MUST 发布对应的 OpenAPI 文档。

#### Scenario: API-01 文档可取

- **WHEN** 请求 OpenAPI 文档
- **THEN** 得到有效的 OpenAPI 3.1，覆盖全部接口

#### Scenario: API-02 契约不漂移

- **WHEN** 契约改变而提交的文档没有更新
- **THEN** 检查失败

#### Scenario: API-03 破坏性改动

- **WHEN** 删除接口或收紧字段
- **THEN** 检查失败

### Requirement: 错误

接口 MUST 用一致的结构返回错误，且 MUST NOT 泄露内部细节。

#### Scenario: API-04 内部故障

- **WHEN** 数据库不可用
- **THEN** 返回 503 与通用说明，不含堆栈或 SQL

#### Scenario: API-05 未知接口

- **WHEN** 请求不存在的接口
- **THEN** 返回 404 的 JSON

#### Scenario: API-06 请求过大或格式错误

- **WHEN** 提交超大正文或非 JSON
- **THEN** 返回 4xx，服务保持正常

### Requirement: 可观测

系统 MUST 提供健康检查，并 MUST 接收真实用户性能指标。

#### Scenario: API-07 健康检查

- **WHEN** 请求健康检查
- **THEN** 数据库可用时 200，不可用时 503

#### Scenario: API-08 性能指标

- **WHEN** 页面上报性能指标
- **THEN** 被记录为结构化日志，不含可识别访客的信息
