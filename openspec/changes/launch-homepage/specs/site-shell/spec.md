# Spec Delta

## Purpose

贯穿全站的语言、导航、无障碍、性能、安全与分享信息。这项能力有独立的验收标准，并由带编号的场景逐条对应到自动化测试。

## ADDED Requirements

### Requirement: 双语

系统 MUST 在 `/` 提供英文、在 `/zh` 提供中文，两者说的是同一件事，但各用各的说法，MUST NOT 逐句直译。第一次来到 `/` 的访客 MUST 看到自己浏览器偏好的语言；访客自己选过的语言 MUST 优先于浏览器的偏好。

#### Scenario: SHELL-01 语言标记

- **WHEN** 打开任一语言版本
- **THEN** `lang` 正确，并互相用 `hreflang` 指向

#### Scenario: SHELL-02 没有遗漏

- **WHEN** 比较两种语言的文案
- **THEN** 键完全一致，没有空白或未翻译的内容

#### Scenario: SHELL-03 每个字都有字形

- **WHEN** 用思源黑体的子集显示中文页面
- **THEN** 页面上的每个汉字和中文标点都在子集里，不会混进别的字体

#### Scenario: SHELL-17 跟随浏览器的语言

- **WHEN** 浏览器偏好中文、没有选过语言的访客打开 `/`，或选过中文的访客再次打开 `/`
- **THEN** 临时跳转到 `/zh`，网址里的参数保留，缓存按语言和选择区分

#### Scenario: SHELL-18 不和访客争

- **WHEN** 访客直接打开 `/zh`、点了「EN」、选过英文，或浏览器没有说明语言
- **THEN** 不跳转；没有脚本时「EN」照样有效；已经打开的页面不会中途换语言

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

### Requirement: 导航跟着人走

导航 MUST 一直在手边，MUST 告诉访客正在看哪一部分，并 MUST 不抢在第一段话之前说出名字。

#### Scenario: SHELL-14 读到哪里亮到哪里

- **WHEN** 向下滚动，经过各个部分
- **THEN** 正在看的部分在导航里被标出；第一屏离开之后，导航里才出现主人的名字

#### Scenario: SHELL-20 只有值得复制的才能选中

- **WHEN** 在页面上拖动、双击或长按
- **THEN** 标题、导航、猫和图形都不会被选中；邮箱可以选中，第一段话用鼠标可以选中

### Requirement: 结尾有人

页面结尾 MUST 让访客看到联系方式和一幅头像，头像 MUST 不依赖图形能力。

#### Scenario: SHELL-15 点阵头像

- **WHEN** 来到页面结尾，指针划过头像
- **THEN** 点阵在指针下显出颜色；手指在头像上划动时页面不滚动；没有 WebGL 时直接显示原图

### Requirement: 快

系统 MUST 先显示文字再加载图形，并 MUST 遵守体积预算。

#### Scenario: SHELL-07 首包预算

- **WHEN** 构建产物
- **THEN** 首页首包 JS 不超过 220 KB（gzip），图形代码不在首包；手机和桌面的 Lighthouse 每一类都是 100

#### Scenario: SHELL-08 布局稳定

- **WHEN** 首页加载到图形出现
- **THEN** 累计布局偏移小于 0.02

#### Scenario: SHELL-21 有文件暂时取不到

- **WHEN** 新版本正在发布，页面需要的文件暂时取不到
- **THEN** 说一句没有加载出来，并自己隔一会儿再试，最多五次；也可以马上再试

#### Scenario: SHELL-19 设备很忙

- **WHEN** 手机忙不过来，「还没看到」和「看到了」一起才通知到页面
- **THEN** 看得见的部分照样能用，不必滚远了再回来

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

#### Scenario: SHELL-16 分享出去的是活的

- **WHEN** 把链接发给别人，而已经有访客留下过颜色
- **THEN** 预览里的猫躺在其中一位访客的光里，每次抽取；能放影片的地方，猫会追着光跑，其他地方是一张图

#### Scenario: SHELL-12 不存在的页面

- **WHEN** 访问不存在的地址
- **THEN** 返回 404 并提供回到首页的链接

### Requirement: 只公开已公开的信息

构建产物 MUST NOT 包含未获确认的个人信息。

#### Scenario: SHELL-13 隐私检查

- **WHEN** 扫描源码与产物
- **THEN** 没有手机号和未获确认的信息
