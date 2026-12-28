# Spec Delta

## Purpose

把 GitHub 上从第一天到今天的公开贡献画成与次数相同数量的光粒，展示从噪声到秩序的过程。这项能力有独立的验收标准，并由带编号的场景逐条对应到自动化测试。

## ADDED Requirements

### Requirement: 真实数据

光粒数量 MUST 等于贡献总数，每粒 MUST 对应真实的一天，页面 MUST 标明数据日期。

#### Scenario: GRAIN-01 数量一致

- **WHEN** 生成布局
- **THEN** 光粒数等于每日贡献之和

#### Scenario: GRAIN-02 位置对应日期

- **WHEN** 光粒排好
- **THEN** 每粒位于其日期对应的列，同一天的光粒沿中轴向两侧堆叠且不重叠

#### Scenario: GRAIN-03 数据有误时拒绝

- **WHEN** GitHub 不回答、拒绝，或给出的总数与明细不符
- **THEN** 保留旧数据，日志写明原因

#### Scenario: GRAIN-08 直接来自 GitHub

- **WHEN** 服务器设好了 GitHub 令牌
- **THEN** 每十分钟向 GitHub 取一次全部年份并存入数据库，页面带着最新的一份打开；访客不等 GitHub，数据库不可用时用仓库里的副本

#### Scenario: GRAIN-09 一年一行

- **WHEN** 数据跨过新年
- **THEN** 新的一年另起一行，各行同一日期上下对齐；今年这一行每天变长

### Requirement: 从噪声到秩序

系统 MUST 随滚动把光粒从噪声排成每年一行的波形，指针 MUST 可以拨散，松开后复原。

#### Scenario: GRAIN-04 滚动排列

- **WHEN** 区块进入视口并继续滚动
- **THEN** 光粒从散乱变为按日期排列的波形；从链接过来时，直接到排好的地方

#### Scenario: GRAIN-05 拨散与复原

- **WHEN** 指针划过后离开
- **THEN** 光粒被推开，随后回到原位

### Requirement: 每一天都能问
访客 MUST 能选中任何一个做过东西的日子，得到日期和件数，并能去看那天做了什么。

#### Scenario: GRAIN-16 点一天

- **WHEN** 鼠标划过、点按某一天，或用键盘选中它
- **THEN** 标出这一天，说出日期和做了多少件；点按之后可以换到前后一个有东西的日子，也可以打开那天的清单；点旁边或按 Esc 收起

### Requirement: 等价表达

系统 MUST 为不能看到或不能运行图形的人提供等价信息。

#### Scenario: GRAIN-06 静态波形

- **WHEN** 没有 WebGPU 或减少动态效果
- **THEN** 直接显示排好的波形

#### Scenario: GRAIN-07 文字摘要

- **WHEN** 辅助技术读取该区块
- **THEN** 得到总数、活跃天数、最多的一天和数据日期

### Requirement: 降级与省电

没有 WebGPU、图形初始化失败或显卡丢失时，系统 MUST 显示同一内容的静态画面；画面不可见时 MUST 停止渲染，并 MUST 尊重「减少动态效果」。

#### Scenario: GRAIN-10 显卡拒绝

- **WHEN** 浏览器认识 WebGPU，却给不出设备
- **THEN** 显示静态波形，控制台没有未处理的错误

#### Scenario: GRAIN-11 设备丢失

- **WHEN** 渲染过程中显卡设备丢失
- **THEN** 切换到静态波形，页面不崩溃

#### Scenario: GRAIN-12 离开视口

- **WHEN** 光粒滚出视口
- **THEN** 不再提交新的帧

#### Scenario: GRAIN-13 减少动态效果

- **WHEN** 用户开启「减少动态效果」
- **THEN** 画面静止，没有持续的帧循环；窗口改变大小时重画一次

#### Scenario: GRAIN-14 资源释放

- **WHEN** 离开页面再返回多次
- **THEN** 显卡资源数量不随次数增长

#### Scenario: GRAIN-15 颜色是真的光谱

- **WHEN** 光粒被拨动，或任何地方要画出某个波长
- **THEN** 颜色由波长算出，全站一致
