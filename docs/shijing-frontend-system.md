# 诗境前端 · 视觉与交互约定

## 一条阅读路径，三个入口组

- 读诗：寻诗 / → 选诗 /poems → 原文 /poems/[id]。从诗人列传 /poets 也能进入原文；诗词课堂 /classrooms 承接样课和课堂记录。
- 游历：诗人对话 /poets/chat、飞花令 /feihualing、诗境舆图 /map。对话和列传独立标记，不因同属 /poets 而误选。
- 雅集：作品广场 /plaza → 广场群聊与好友 /plaza/chat；我的书斋 /mine 承接个人作品。

桌面直接显示链接并用细线分组；手机保留品牌、目录、账户，目录内排列三列链接和雅乐。Tab 可跳至正文；Esc 关闭目录、登录窗并还焦。站内链接用 ShijingLink，保留浏览器新标签、后退与前进。不要用定时器模拟页面加载。

## 样式与状态

- components/poetry/shijing-type.css 维护 --shijing-paper、--shijing-panel、--shijing-ink、--shijing-muted、--shijing-seal、--shijing-moss 和 --shijing-rule。标题、诗句用 --shijing-serif，控件用 --shijing-sans，题签才用 --shijing-calligraphy。tokens.css 的 .shijingTokens 供旧阅读页面兼容。
- --shijing-content-width、--shijing-content-gutter 控制版心和页边距；--shijing-rhythm、--shijing-radius、--shijing-hairline 和 --shijing-shadow 控制留白、圆角、线条和轻阴影。--shijing-art 指向本地江亭图；配图用于首屏、横幅、全页反馈，不在长文下面直接铺高对比图。
- components/poetry/shijing-state.tsx 提供 ShijingState：kind 取 loading、empty、error，title 必填；detail 写下一步，action 传入按钮或链接，fullPage 只用于页面边界。业务查询失败应保留输入和过滤条件，避免把请求失败写成查无结果。
- 七个诗境栏目各自提供 loading.tsx、error.tsx；选诗和列传还有 not-found.tsx。scroll-transition.tsx 仅在实际切换时显示无阻挡提示；系统减少动态效果时使用静态提示。课堂编辑器、后台、画布和通话保留专用操作，不全局重写表单和滚动行为。

## 参考与回归

设计参考（借鉴模式，不导入代码）：[古文](https://github.com/ghostcode/guwen) 的纸墨与横排阅读、[古文阅读器](https://github.com/hoveychen/guwen-reader/blob/main/index.html) 的阅读层次与目录、[古诗词站](https://github.com/daichangya/chinese-poetry-site) 的设计系统；可访问性参照 [GOV.UK 跳至内容](https://design-system.service.gov.uk/components/skip-link/)，加载边界参照 [Next.js loading](https://nextjs.org/docs/app/api-reference/file-conventions/loading)。

回归至少覆盖 320、390、760、1121、1440 宽度；键盘从目录到栏目、Esc 还焦；移动端登录；慢网络与减少动态效果；无效篇目链接返回选诗；点击精确标题、无结果手动录入、样课与长卷。
