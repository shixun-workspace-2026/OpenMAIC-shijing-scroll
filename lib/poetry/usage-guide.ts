import { SHIJING_SUPPORT_EMAIL, SHIJING_PASSWORD_RESET_MAILTO } from './support';

export type GuideSectionId = 'start' | 'map' | 'classroom' | 'study' | 'notes' | 'chat';

interface GuideChapter {
  readonly id: GuideSectionId;
  readonly label: string;
  readonly title: string;
  readonly intro: string;
  readonly steps: readonly { title: string; text: string }[];
  readonly tip: string;
  readonly links: readonly { label: string; href: string }[];
}

/** Keep instructions next to the actual feature names and routes used in the app. */
export const SHIJING_GUIDE: readonly GuideChapter[] = [
  {
    id: 'start',
    label: '开始使用',
    title: '从一首喜欢的诗开始',
    intro: '读一首诗，走一段路，再把此刻的感悟收进自己的书斋。',
    steps: [
      {
        title: '选诗入境',
        text: '在「诗词课堂」进入选诗页，按诗名、作者或诗句检索。选中后先读原文，也可以体验《枫桥夜泊》样课。',
      },
      {
        title: '循迹寻人',
        text: '在「诗境舆图」寻找诗里的地点，或沿诗人行迹浏览不同时期。打开「诗人列传」，可按朝代读小传、查看作品。',
      },
      {
        title: '留住自己的读诗时刻',
        text: '登录后，在「我的书斋」查看作品、整理札记，也可以到「作品广场」欣赏诗友的创作。',
      },
      {
        title: '忘记密码怎么办',
        text: `请联系管理员协助重置，邮箱：${SHIJING_SUPPORT_EMAIL}。请提供用户名或诗号，管理员核实账号归属后协助处理。请勿发送密码或验证码。`,
      },
    ],
    tip: '列传首页的「寻人」入口藏在画面中上方，移入鼠标或用键盘聚焦即可发现；展开后可搜索，也可点「全部诗人」。',
    links: [
      { label: '去选一首诗', href: '/poems' },
      { label: '浏览诗人列传', href: '/poets' },
      { label: '玩一局飞花令', href: '/feihualing' },
      { label: '与诗人对话', href: '/poets/chat' },
      { label: '联系管理员（密码重置）', href: SHIJING_PASSWORD_RESET_MAILTO },
    ],
  },
  {
    id: 'map',
    label: '诗境舆图',
    title: '在山河之间读懂诗句',
    intro: '先选探索方式，再点地点。地图近景与右侧详情会一起更新。',
    steps: [
      {
        title: '选一种探索方式',
        text: '「以诗寻地」搜索诗名或诗句，点击原诗中的地名聚焦；「诗人行迹」按诗人与时期看路线；「寻地览胜」直接搜索古今地名、名山或省份。',
      },
      {
        title: '看清一个地点',
        text: '选择地点后，查看位置、实景与相关诗词。已接入的建筑模型会自动收近；手动拖远后，再次选择同一地点或点击「寻地」可重新聚焦。',
      },
      {
        title: '从一地走向一省',
        text: '鼠标停在省域上可查看高亮，双击省份查看当地诗词与景点。点击「复位 3D 视角」恢复全国全景。',
      },
    ],
    tip: '操作小抄对应默认旋转模式。点击「旋转地图」可切换拖动方式；触屏上可单指转动，双指缩放与平移。',
    links: [{ label: '去诗境舆图', href: '/map' }],
  },
  {
    id: 'classroom',
    label: '诗词课堂',
    title: '从原诗到声画课堂',
    intro: '先确认原文，再开始创作。已有作品可以随时回到书斋继续观看。',
    steps: [
      {
        title: '找到并确认原诗',
        text: '搜索诗名、作者或诗句，选择合适版本。长诗可上下滚动阅读，并按页面提示填写用于课堂的摘录。',
      },
      {
        title: '开始生成课堂',
        text: '点击生成按钮，按页面提示确认大纲并等待课件与媒体完成。生成耗时较长时，可以回到书斋查看进行中的创作。',
      },
      {
        title: '观看朗诵与讲解',
        text: '进入作品后，在「完整朗诵」与课件讲解之间切换。视频角落的全屏按钮可放大播放区域，播放条可暂停、拖动进度或切换分镜。',
      },
    ],
    tip: '第一次使用可以先体验《枫桥夜泊》样课。若播放没有声音，先检查播放器静音与音量，再检查浏览器标签页是否被静音。',
    links: [
      { label: '选择诗词', href: '/poems' },
      { label: '浏览诗词课堂', href: '/classrooms' },
    ],
  },
  {
    id: 'study',
    label: '我的书斋',
    title: '把创作与收藏安放好',
    intro: '登录后，自己的诗藏、札记与课堂作品都可以从这里找到。',
    steps: [
      {
        title: '找回自己的作品',
        text: '切换到「我的作品」，可搜索作品名称，进入课堂观看，也可继续尚未完成的创作。已有视频的作品封面会使用首帧。',
      },
      {
        title: '把作品分享给诗友',
        text: '在作品卡片上点击「发布到广场」。发布后可查看公开版；继续修改私藏作品后，点击「更新公开版本」同步给其他人。',
      },
      {
        title: '管理个人信息',
        text: '在书斋名片处编辑头像与个人资料，也可以修改密码、切换账号或退出登录。',
      },
      {
        title: '忘记密码怎么办',
        text: `请联系管理员协助重置，邮箱：${SHIJING_SUPPORT_EMAIL}。请提供用户名或诗号，管理员核实账号归属后协助处理。请勿发送密码或验证码。`,
      },
    ],
    tip: '公开版是发布时保存的一份作品。修改自己的课堂后，记得更新公开版本，诗友才会看到新的内容。',
    links: [
      { label: '打开我的作品', href: '/mine?tab=works' },
      { label: '逛作品广场', href: '/plaza' },
      { label: '联系管理员（密码重置）', href: SHIJING_PASSWORD_RESET_MAILTO },
    ],
  },
  {
    id: 'notes',
    label: '札记',
    title: '一句摘录，一点自己的感悟',
    intro: '把读到的诗句与想到的事情放在一起，慢慢积成自己的读诗札记。',
    steps: [
      {
        title: '打开札记本',
        text: '登录后进入「我的书斋 → 札记」，选择或新建札记。在读诗、看课堂时，也可以通过页面上的札记入口记录感想。',
      },
      {
        title: '整理摘句与文字',
        text: '在编辑区书写内容，保留原诗引用与来源。引用内容可通过对应的编辑操作调整，方便以后回到原文继续阅读。',
      },
      {
        title: '把图片贴进札记',
        text: '复制图片后，先点击札记正文的编辑区域，再按 Ctrl＋V；Mac 使用 Command＋V。等待上传完成，并留意编辑器的保存状态。',
      },
    ],
    tip: '如果粘贴后只有文字链接，请确认剪贴板里复制的是图片本身，而不是图片地址。',
    links: [{ label: '打开我的札记', href: '/mine?tab=notes' }],
  },
  {
    id: 'chat',
    label: '诗友聊天',
    title: '把诗、地点与作品一起聊',
    intro: '在「诗友雅集」选择会话后，可以发送文字、图片、语音或诗境内容卡片。',
    steps: [
      {
        title: '用 @ 添加内容卡片',
        text: '在输入框输入 @，选择「诗词、舆图、小传、作品」之一，再搜索并确认内容。卡片会先加入草稿，点击发送后才会发给对方。',
      },
      {
        title: '把分享范围选准确',
        text: '「@舆图」可选择地点或诗人行迹，行迹可细选到某个时期；「@小传」可选择整篇或其中一句；「@作品」从自己的已发布作品中选择。',
      },
      {
        title: '补充图片、语音与引用',
        text: '通过输入区工具添加图片或录制语音；也可以引用一条消息继续回复。发送前先检查当前会话与待发送内容。',
      },
    ],
    tip: '语音录制需要浏览器的麦克风权限。想分享私藏作品时，先在书斋发布，再回到聊天选择「@作品」。',
    links: [
      { label: '进入诗友雅集', href: '/plaza/chat' },
      { label: '查看我的作品', href: '/mine?tab=works' },
    ],
  },
];

export function guideSectionForPath(path: string): GuideSectionId {
  if (path === '/map' || path.startsWith('/map/')) return 'map';
  if (path.startsWith('/plaza/chat')) return 'chat';
  if (path === '/mine') return 'study';
  if (/^\/(poems|classrooms|classroom|generation-preview)(\/|$)/.test(path)) return 'classroom';
  return 'start';
}
