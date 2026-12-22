# Spec Delta

## Purpose

项目列表由三条可以重排、可以调参的命令驱动，让访客亲手体验「顺序决定结果」。这项能力有独立的验收标准，并由带编号的场景逐条对应到自动化测试。

## ADDED Requirements

### Requirement: 命令语义

系统 MUST 按从左到右的顺序对公开项目执行 `grep`、`sort`、`head`，每条命令恰好出现一次。

#### Scenario: PIPE-01 筛选

- **WHEN** `grep` 选择某个主题
- **THEN** 只保留带有该主题的项目

#### Scenario: PIPE-02 排序

- **WHEN** `sort` 选择最近或名称
- **THEN** 结果是输入的重新排列，并按所选键有序

#### Scenario: PIPE-03 截取

- **WHEN** `head` 取 n 条
- **THEN** 结果是输入的前 n 条，不足 n 条时全部保留

#### Scenario: PIPE-04 顺序决定结果

- **WHEN** 把 `head` 移到 `grep` 之前
- **THEN** 先截取再筛选，结果可以与原顺序不同

### Requirement: 状态在网址里

系统 MUST 把命令顺序与参数写入网址，并 MUST 容忍无效的网址。

#### Scenario: PIPE-05 可分享

- **WHEN** 打开带有命令参数的网址
- **THEN** 首次渲染就是对应的顺序与结果

#### Scenario: PIPE-06 无效参数

- **WHEN** 网址参数残缺、重复或无法识别
- **THEN** 使用默认管道，不报错

#### Scenario: PIPE-07 后退

- **WHEN** 调整命令后按浏览器后退
- **THEN** 恢复之前的管道

### Requirement: 操作方式

系统 MUST 支持指针、触摸和键盘重排，并 MUST 播报结果变化。

#### Scenario: PIPE-08 拖动

- **WHEN** 拖动一块玻璃越过相邻的一块
- **THEN** 两者交换位置，列表更新

#### Scenario: PIPE-09 键盘

- **WHEN** 聚焦一条命令并按方向键移动
- **THEN** 命令换位，焦点仍在同一条命令上

#### Scenario: PIPE-10 播报

- **WHEN** 结果发生变化
- **THEN** 读屏听到新的结果数量

#### Scenario: PIPE-11 没有结果

- **WHEN** 管道得到空结果
- **THEN** 说明原因，并提供一键恢复

#### Scenario: PIPE-12 顺序让结果变少

- **WHEN** `head` 排在 `grep` 之前，因此 `grep` 只看到一部分项目
- **THEN** 说明是谁先运行，以及 `grep` 看到了几条

#### Scenario: PIPE-13 看全部项目

- **WHEN** 列表没有列出全部项目，访客按下“看全部”
- **THEN** 列出全部项目，顺序不变，网址随之更新；同一个按钮变成“收起”，焦点留在上面
