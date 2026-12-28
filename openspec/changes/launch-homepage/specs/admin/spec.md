# Spec Delta

## Purpose

站长在 `/admin` 看访客、运行状况和 SEO，也在这里改内容。访客数据来自 Cloudflare 已有的统计，网站自己不另外记录。这项能力有独立的验收标准，并由带编号的场景逐条对应到自动化测试。

## ADDED Requirements

### Requirement: 只有站长能进

`/api/admin/*` 的每个地址 MUST 先确认请求来自站长的有效会话，确认之前 MUST NOT 查询或返回任何数据。站长由 GitHub 账号的编号认定，不看名字和邮箱。

#### Scenario: ADMIN-01 门

- **WHEN** 没有会话、会话是伪造的、已经退出、已经过期，或者来自别的 GitHub 账号
- **THEN** 每个地址都返回 401，不查询统计，也不为别的账号留下任何记录；会话属于站长时才返回数据

#### Scenario: ADMIN-02 不进搜索结果

- **WHEN** 请求后台的页面
- **THEN** 响应要求搜索引擎不收录，也不允许缓存；页面本身不含任何数据，没登录的人只看到登录按钮

### Requirement: 看得到每个访客

系统 MUST 按时间和网站列出访客的 IP、国家、设备、系统、浏览器、请求数、最早和最近的时间，并能展开一个 IP 的每次请求。站长自己打开后台的请求 MUST NOT 算进去。

#### Scenario: ADMIN-03 统计

- **WHEN** 站长选择时间和网站，或打开一个 IP
- **THEN** 只查询所选的范围，给出总数和每小时或每天的变化，没有数据的时段补成 0；参数不对时返回 400 且不查询；Cloudflare 没有回应时返回 502，原因只写进日志

#### Scenario: ADMIN-04 流量页

- **WHEN** 站长打开流量页，切换指标和时间，筛选、排序、点开一个 IP 再关上
- **THEN** 显示对应的数据，地址栏记住所选的页面和范围，手机上页面不左右滚动，键盘也能完成，关上后焦点回到原处

### Requirement: 一眼看到要处理的事

系统 MUST 从统计里找出需要站长处理的问题，按严重程度放在最上面，并把扫描和主动拒绝跟真正的故障分开。

#### Scenario: ADMIN-10 打开速度

- **WHEN** 看一个网站的 LCP、INP、FCP、TTFB、CLS
- **THEN** 按 Google 公布的界线标成好、一般、差，没有测到的不评价

#### Scenario: ADMIN-11 失败的原因

- **WHEN** 有地址返回 400 以上
- **THEN** 分成该修的、主动拒绝的、浏览器自己找的和扫描，该修的排最前，服务器自己出错一律算该修

#### Scenario: ADMIN-12 要处理的判断

- **WHEN** Worker 反复报错、有 5xx、有很多人撞上的 404，或核心指标为差
- **THEN** 列成要处理的问题，最严重的在前；扫描、拒绝和偶发的错误不列

#### Scenario: ADMIN-13 监控页

- **WHEN** 站长打开监控
- **THEN** 告警在最上面并写明次数，没有时也说明；状态码、Worker 调用和核心指标用图表示；错误请求可以只看站点异常，手机上页面不左右滚动

### Requirement: 看得到搜索引擎怎么看这个网站

系统 MUST 列出爬虫、搜索来源和 Google 搜索表现，并检查中英文首页是否具备收录需要的信息。Google 的密钥 MUST 只有只读权限，且 MUST NOT 出现在响应和日志里。

#### Scenario: ADMIN-20 爬虫和搜索引擎

- **WHEN** 统计里有爬虫和搜索来源
- **THEN** 同一爬虫合成一行，写明类型、次数、最近时间和读过的地址，只有搜索引擎的来源才算搜索

#### Scenario: ADMIN-21 按天的数据

- **WHEN** Google 省略没有数据的日子
- **THEN** 中间补成 0，还没统计到的最近几天不画成 0

#### Scenario: ADMIN-22 首页自查

- **WHEN** 检查中英文首页
- **THEN** 逐项判断能否打开、标题、描述、h1、规范网址、hreflang 互指、分享图片、JSON-LD、noindex、站点地图和 robots.txt，有问题的排前面

#### Scenario: ADMIN-23 robots.txt

- **WHEN** 判断 Google 能不能读一个地址
- **THEN** 只用最匹配的那组规则，最长的规则优先，一样长时放行

#### Scenario: ADMIN-24 向 Google 取令牌

- **WHEN** 查询 Search Console
- **THEN** 用服务账号的私钥签名，只申请只读权限，令牌用到快过期为止，被拒绝后重新申请

#### Scenario: ADMIN-25 Google 的数据

- **WHEN** 站长选择时间和网站
- **THEN** 按加州日期查询，返回总数、每天、搜索词、页面和站点地图，选单个网站时只含它的页面

#### Scenario: ADMIN-26 Google 接口

- **WHEN** 请求 /api/admin/google
- **THEN** 不是站长返回 401 且不问 Google，参数不对返回 400，没配置返回 503，Google 拒绝返回 502；原因只进日志，日志里没有密钥和令牌

#### Scenario: ADMIN-27 SEO 页

- **WHEN** 站长打开 SEO
- **THEN** 看到搜索表现、搜索来源和爬虫，能点开一个爬虫；没接 Google 时写清步骤，接错时提示查什么

#### Scenario: ADMIN-28 自查真实页面

- **WHEN** 打开 SEO 页
- **THEN** 浏览器重新读取 `/` 和 `/zh` 并给出每页的结果

### Requirement: 门的行为经过证明

决定放行还是拒绝的 MUST 是一个纯函数，线上运行的和被验证的 MUST 是同一份代码；每条性质 MUST 有一个故意改坏的变体证明检查会失败。

#### Scenario: ADMIN-40 谁能读

- **WHEN** 请求没有会话、cookie 是伪造的，或会话属于别的 GitHub 账号
- **THEN** 不返回任何数据；只有站长的有效会话才能读到数据

#### Scenario: ADMIN-41 旧 cookie

- **WHEN** 会话已经退出或过期，之后任何时候再用原来的 cookie
- **THEN** 一律返回 401

#### Scenario: ADMIN-42 陌生人不留痕迹

- **WHEN** 别的 GitHub 账号尝试登录
- **THEN** 数据库里不留下用户、会话或账号记录

#### Scenario: ADMIN-43 跨站请求

- **WHEN** 请求来自别的网站、写入不是 JSON，或写的不是内容
- **THEN** 拒绝（403、415 或 405），什么都不改

#### Scenario: ADMIN-44 站长总能进来

- **WHEN** 登录已经配置好，站长登录
- **THEN** 无论之前发生过什么都能进来，并且门允许写内容

#### Scenario: ADMIN-45 没有别的入口

- **WHEN** 请求发到别的域名，或 `/api/auth` 下除发起登录、GitHub 回调、退出以外的地址
- **THEN** 返回 404，Better Auth 不会看到它

#### Scenario: ADMIN-46 塞不满数据库

- **WHEN** 同一地址登录请求过多，或请求体超过 4 KB
- **THEN** 返回 429 或 413，不交给 Better Auth；反复发起登录不在数据库留下记录
