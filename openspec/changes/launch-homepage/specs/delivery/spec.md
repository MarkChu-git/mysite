# Spec Delta

## Purpose

让每次改动在合并前得到充分验证，并能安全发布。这项能力有独立的验收标准，并由带编号的场景逐条对应到自动化测试。

## ADDED Requirements

### Requirement: 合并门禁

系统 MUST 在每个合并请求上运行全部必需检查，并汇总为唯一的结论。

#### Scenario: SHIP-01 任一检查失败

- **WHEN** 任何必需检查失败、取消或被意外跳过
- **THEN** 汇总结论为失败

#### Scenario: SHIP-02 规格有测试

- **WHEN** 某个场景没有任何测试引用
- **THEN** 检查失败

#### Scenario: SHIP-03 门禁有效

- **WHEN** 向代码中放入各类已知错误
- **THEN** 对应的门禁失败

### Requirement: 测试充分

测试 MUST 能发现对核心逻辑的改动，而不仅仅是执行到它。

#### Scenario: SHIP-04 变异测试

- **WHEN** 对领域层与服务层做变异测试
- **THEN** 得分不低于约定门槛

### Requirement: 关键协议经过形式化验证

访客提交协议、画布生命周期与管道语义 MUST 通过模型检查，且每个检查 MUST 有一个会失败的错误变体。

#### Scenario: SHIP-07 模型检查

- **WHEN** 对全部模型运行检查器
- **THEN** 所有可达状态满足不变量与活性，没有被跳过的导出函数

#### Scenario: SHIP-08 错误变体被发现

- **WHEN** 对每个模型的错误变体运行检查器
- **THEN** 检查器报告违反并给出步骤

### Requirement: 发布

发布 MUST 默认关闭，开启后 MUST 依次迁移、部署、验证，失败 MUST 回滚代码。

#### Scenario: SHIP-05 未配置凭据

- **WHEN** 仓库没有启用发布
- **THEN** 发布流程跳过，不影响其他检查

#### Scenario: SHIP-06 迁移安全

- **WHEN** 迁移包含删除或改名
- **THEN** 检查失败
