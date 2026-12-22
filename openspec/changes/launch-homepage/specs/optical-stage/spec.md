# Spec Delta

## Purpose

首屏光学台：名字作为唯一光源，穿过三块代表命令的玻璃产生色散。它是访客对网站的第一印象，并在任何设备上都保持完整。这项能力有独立的验收标准，并由带编号的场景逐条对应到自动化测试。

## ADDED Requirements

### Requirement: 真实标题

页面 MUST 用真实的 HTML 标题呈现名字，画布 MUST 对辅助技术隐藏。

#### Scenario: STAGE-01 脚本未执行时名字可读

- **WHEN** 浏览器关闭 JavaScript 打开首页
- **THEN** 页面上可以看到名字和一句话介绍

#### Scenario: STAGE-02 画布不进入无障碍树

- **WHEN** 辅助技术读取首屏
- **THEN** 只读到一次名字，读不到画布

### Requirement: 光学渲染

支持 WebGPU 时，系统 MUST 渲染名字的光穿过玻璃后的折射与连续色散，玻璃以外 MUST 保持中性色。

#### Scenario: STAGE-03 颜色只出现在光里

- **WHEN** 渲染静止的光学台并测量饱和度
- **THEN** 玻璃与其投下的光之外的区域没有可察觉的彩色

#### Scenario: STAGE-04 玻璃位置对应命令顺序

- **WHEN** 命令顺序改变并稳定后
- **THEN** 三块玻璃从左到右的顺序与命令顺序一致

### Requirement: 降级画面

没有 WebGPU 或图形初始化失败时，系统 MUST 显示同一构图的静态画面，且功能 MUST 不受影响。

#### Scenario: STAGE-05 没有 WebGPU

- **WHEN** 浏览器不提供 WebGPU
- **THEN** 显示静态画面，管道仍可操作，控制台没有未处理的错误

#### Scenario: STAGE-06 设备丢失

- **WHEN** 渲染过程中显卡设备丢失
- **THEN** 切换到静态画面，页面不崩溃

### Requirement: 克制用电

系统 MUST 在画面不可见时停止渲染，并尊重「减少动态效果」。

#### Scenario: STAGE-07 离开视口

- **WHEN** 首屏滚出视口
- **THEN** 不再提交新的帧

#### Scenario: STAGE-08 减少动态效果

- **WHEN** 用户开启「减少动态效果」
- **THEN** 画面静止，没有持续的帧循环

#### Scenario: STAGE-09 资源释放

- **WHEN** 离开页面再返回多次
- **THEN** 显卡资源数量不随次数增长
