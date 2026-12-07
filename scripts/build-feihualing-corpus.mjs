/** Build the offline Feihualing corpus from the project's pinned source snapshot. */
import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const sourceDir = resolve(projectRoot, process.argv[2] || 'poetry-library');
const dataDir = join(projectRoot, 'data');
const snapshot = 'b8594f81a89752241442f2ce267d6f66f96704ee';
const sourceRoot = 'https://github.com/chinese-poetry/chinese-poetry';
const openccVersion = 'ver.1.1.9';
const readSource = (file) => readFile(join(sourceDir, file), 'utf8');
const sourceManifest = JSON.parse(await readSource('manifest.json'));
assert.equal(sourceManifest.snapshot, snapshot, 'Unexpected poetry-library source revision');

function dictionary(text) {
  const entries = text
    .split(/\r?\n/)
    .filter((line) => line.includes('\t') && !line.startsWith('#'))
    .map((line) => {
      const [from, choices] = line.trim().split('\t');
      return [from, choices.split(' ')[0]];
    });
  return new Map(entries.filter(([from, to]) => from !== to));
}

const characters = dictionary(await readSource('TSCharacters.txt'));
const phrases = dictionary(await readSource('TSPhrases.txt'));
const phrasePattern = new RegExp(
  [...phrases.keys()]
    .sort((a, b) => b.length - a.length)
    .map((text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|'),
  'gu',
);
const simplify = (text) =>
  Array.from(text.normalize('NFKC').replace(phrasePattern, (match) => phrases.get(match)))
    .map((character) => characters.get(character) ?? character)
    .join('');

function* orderedClauses(paragraphs) {
  let complete = [];
  for (const paragraph of paragraphs) {
    for (const fragment of simplify(paragraph).split(/[，。；、！？：,.!?;:\r\n]/u)) {
      const clause = fragment.replace(/[\s“”‘’「」『』]/gu, '');
      if (!clause) continue;
      if (/^\p{Script=Han}{2,40}$/u.test(clause)) {
        complete.push(clause);
      } else {
        // Editorial notes and damaged text break adjacency rather than creating an invented couplet.
        if (complete.length) yield complete;
        complete = [];
      }
    }
  }
  if (complete.length) yield complete;
}

function* readWorks(data, defaultAuthor = '佚名') {
  if (Array.isArray(data)) {
    for (const child of data) yield* readWorks(child, defaultAuthor);
    return;
  }
  if (typeof data !== 'object' || !data) return;
  const author = simplify(typeof data.author === 'string' ? data.author : defaultAuthor)
    .replace(/^\([^)]{1,12}\)\s*/u, '')
    .trim();
  const title = data.title || data.chapter || data.rhythmic;
  const paragraphs = data.paragraphs ?? data.para ?? data.content;
  if (
    typeof title === 'string' &&
    Array.isArray(paragraphs) &&
    paragraphs.every((p) => typeof p === 'string')
  ) {
    const heading = simplify(title).trim();
    for (const lines of orderedClauses(paragraphs)) {
      yield { author, title: data.rhythmic === title ? `${heading}·${lines[0]}` : heading, lines };
    }
    return;
  }
  if (Array.isArray(data.content)) yield* readWorks(data.content, author);
}

// Identify familiar works by the author and an exact clause, independent of variation in book titles.
const familiarKeys = new Map(
  `李白|床前明月光|静夜思
李白|日照香炉生紫烟|望庐山瀑布
李白|桃花潭水深千尺|赠汪伦
李白|朝辞白帝彩云间|早发白帝城
李白|故人西辞黄鹤楼|黄鹤楼送孟浩然之广陵
李白|天门中断楚江开|望天门山
李白|众鸟高飞尽|独坐敬亭山
李白|君不见黄河之水天上来|将进酒
李白|花间一壶酒|月下独酌·其一
李白|明月出天山|关山月
李白|渡远荆门外|渡荆门送别
王维|独在异乡为异客|九月九日忆山东兄弟
王维|渭城朝雨浥轻尘|送元二使安西
王维|红豆生南国|相思
王维|空山新雨后|山居秋暝
王维|大漠孤烟直|使至塞上
王维|行到水穷处|终南别业
王维|人闲桂花落|鸟鸣涧
王维|空山不见人|鹿柴
王维|独坐幽篁里|竹里馆
骆宾王|鹅鹅鹅|咏鹅
骆宾王|曲项向天歌|咏鹅
贺知章|碧玉妆成一树高|咏柳
贺知章|少小离家老大回|回乡偶书
王之涣|白日依山尽|登鹳雀楼
王之涣|黄河远上白云间|凉州词
孟浩然|春眠不觉晓|春晓
孟浩然|故人具鸡黍|过故人庄
孟浩然|移舟泊烟渚|宿建德江
杜甫|两个黄鹂鸣翠柳|绝句
杜甫|迟日江山丽|绝句二首·其一
杜甫|江碧鸟逾白|绝句二首·其二
杜甫|黄四娘家花满蹊|江畔独步寻花·其六
杜甫|黄师塔前江水东|江畔独步寻花·其五
杜甫|国破山河在|春望
杜甫|风急天高猿啸哀|登高
杜甫|好雨知时节|春夜喜雨
杜甫|正是江南好风景|江南逢李龟年
杜甫|露从今夜白|月夜忆舍弟
杜甫|剑外忽传收蓟北|闻官军收河南河北
杜甫|会当凌绝顶|望岳
张继|月落乌啼霜满天|枫桥夜泊
杜牧|清明时节雨纷纷|清明
杜牧|停车坐爱枫林晚|山行
杜牧|千里莺啼绿映红|江南春
杜牧|银烛秋光冷画屏|秋夕
柳宗元|千山鸟飞绝|江雪
刘禹锡|湖光秋月两相和|望洞庭
刘禹锡|九曲黄河万里沙|浪淘沙·其一
刘禹锡|朱雀桥边野草花|乌衣巷
刘禹锡|自古逢秋悲寂寥|秋词·其一
韩愈|天街小雨润如酥|早春呈水部张十八员外·其一
白居易|离离原上草|赋得古原草送别
白居易|小娃撑小艇|池上
白居易|一道残阳铺水中|暮江吟
白居易|人间四月芳菲尽|大林寺桃花
白居易|春来江水绿如蓝|忆江南·江南好
白居易|孤山寺北贾亭西|钱塘湖春行
崔护|去年今日此门中|题都城南庄
罗隐|不论平地与山尖|蜂
李绅|春种一粒粟|悯农·其一
李绅|锄禾日当午|悯农·其二
孟郊|慈母手中线|游子吟
孟郊|春风得意马蹄疾|登科后
高适|千里黄云白日曛|别董大·其一
王翰|葡萄美酒夜光杯|凉州词
王昌龄|秦时明月汉时关|出塞·其一
王昌龄|寒雨连江夜入吴|芙蓉楼送辛渐·其一
张志和|西塞山前白鹭飞|渔歌子
张九龄|海上生明月|望月怀远
张若虚|春江潮水连海平|春江花月夜
苏轼|竹外桃花三两枝|惠崇春江晚景·其一
苏轼|横看成岭侧成峰|题西林壁
苏轼|水光潋滟晴方好|饮湖上初晴后雨·其二
苏轼|黑云翻墨未遮山|六月二十七日望湖楼醉书·其一
苏轼|荷尽已无擎雨盖|赠刘景文
苏轼|明月几时有|水调歌头·明月几时有
苏轼|大江东去|念奴娇·赤壁怀古
苏轼|莫听穿林打叶声|定风波·莫听穿林打叶声
苏轼|老夫聊发少年狂|江城子·密州出猎
苏轼|山下兰芽短浸溪|浣溪沙·游蕲水清泉寺
王安石|墙角数枝梅|梅花
王安石|爆竹声中一岁除|元日
王安石|京口瓜洲一水间|泊船瓜洲
王安石|茅檐长扫净无苔|书湖阴先生壁
王安石|飞来山上千寻塔|登飞来峰
杨万里|泉眼无声惜细流|小池
杨万里|毕竟西湖六月中|晓出净慈寺送林子方
杨万里|篱落疏疏一径深|宿新市徐公店·其二
陆游|山重水复疑无路|游山西村
陆游|死去元知万事空|示儿
陆游|三万里河东入海|秋夜将晓出篱门迎凉有感·其二
陆游|纸上得来终觉浅|冬夜读书示子聿
陆游|驿外断桥边|卜算子·咏梅
朱熹|胜日寻芳泗水滨|春日
朱熹|半亩方塘一鉴开|观书有感·其一
叶绍翁|应怜屐齿印苍苔|游园不值
范成大|昼出耘田夜绩麻|四时田园杂兴
范成大|梅子金黄杏子肥|四时田园杂兴
翁卷|绿遍山原白满川|乡村四月
雷震|草满池塘水满陂|村晚
林升|山外青山楼外楼|题临安邸
文天祥|辛苦遭逢起一经|过零丁洋
辛弃疾|明月别枝惊鹊|西江月·夜行黄沙道中
辛弃疾|茅檐低小|清平乐·村居
辛弃疾|醉里挑灯看剑|破阵子·为陈同甫赋壮词以寄之
辛弃疾|东风夜放花千树|青玉案·元夕
辛弃疾|少年不识愁滋味|丑奴儿·书博山道中壁
李清照|昨夜雨疏风骤|如梦令·昨夜雨疏风骤
李清照|常记溪亭日暮|如梦令·常记溪亭日暮
李清照|生当作人杰|夏日绝句
李清照|寻寻觅觅|声声慢·寻寻觅觅
李清照|薄雾浓云愁永昼|醉花阴·薄雾浓云愁永昼
晏殊|一曲新词酒一杯|浣溪沙·一曲新词酒一杯
李煜|春花秋月何时了|虞美人·春花秋月何时了
李煜|无言独上西楼|相见欢·无言独上西楼
马致远|枯藤老树昏鸦|天净沙·秋思
纳兰性德|山一程|长相思·山一程
曹操|东临碣石|观沧海
曹操|神龟虽寿|龟虽寿
屈原|路曼曼其修远兮|离骚
佚名|蒹葭苍苍|蒹葭
佚名|关关雎鸠|关雎`
    .split('\n')
    .map((line) => {
      const [author, clause, title] = line.split('|');
      return [`${author}|${clause}`, title];
    }),
);

// Common editions and works absent from the pinned anthologies. Ancient verse text only.
const curated = [
  ['静夜思', '李白', '床前明月光，疑是地上霜。举头望明月，低头思故乡。'],
  ['静夜思', '李白', '床前明月光，疑是地上霜。举头望山月，低头思故乡。'],
  ['泊船瓜洲', '王安石', '京口瓜洲一水间，钟山只隔数重山。春风又绿江南岸，明月何时照我还。'],
  ['钟山即事', '王安石', '涧水无声绕竹流，竹西花草弄春柔。茅檐相对坐终日，一鸟不鸣山更幽。'],
  ['清明', '杜牧', '清明时节雨纷纷，路上行人欲断魂。借问酒家何处有，牧童遥指杏花村。'],
  ['山行', '杜牧', '远上寒山石径斜，白云生处有人家。停车坐爱枫林晚，霜叶红于二月花。'],
  ['咏鹅', '骆宾王', '鹅鹅鹅，曲项向天歌。白毛浮绿水，红掌拨清波。'],
  ['春晓', '孟浩然', '春眠不觉晓，处处闻啼鸟。夜来风雨声，花落知多少。'],
  ['悯农·其二', '李绅', '锄禾日当午，汗滴禾下土。谁知盘中餐，粒粒皆辛苦。'],
  ['村居', '高鼎', '草长莺飞二月天，拂堤杨柳醉春烟。儿童散学归来早，忙趁东风放纸鸢。'],
  ['竹石', '郑燮', '咬定青山不放松，立根原在破岩中。千磨万击还坚劲，任尔东西南北风。'],
  ['石灰吟', '于谦', '千锤万凿出深山，烈火焚烧若等闲。粉骨碎身浑不怕，要留清白在人间。'],
  ['己亥杂诗·其五', '龚自珍', '浩荡离愁白日斜，吟鞭东指即天涯。落红不是无情物，化作春泥更护花。'],
  ['所见', '袁枚', '牧童骑黄牛，歌声振林樾。意欲捕鸣蝉，忽然闭口立。'],
  ['墨梅', '王冕', '我家洗砚池头树，朵朵花开淡墨痕。不要人夸好颜色，只留清气满乾坤。'],
  ['墨梅', '王冕', '吾家洗砚池头树，个个花开淡墨痕。不要人夸好颜色，只流清气满乾坤。'],
  [
    '长歌行',
    '佚名',
    '青青园中葵，朝露待日晞。阳春布德泽，万物生光辉。常恐秋节至，焜黄华叶衰。百川东到海，何时复西归。少壮不努力，老大徒伤悲。',
  ],
  [
    '江南',
    '佚名',
    '江南可采莲，莲叶何田田。鱼戏莲叶间。鱼戏莲叶东，鱼戏莲叶西，鱼戏莲叶南，鱼戏莲叶北。',
  ],
  ['敕勒歌', '佚名', '敕勒川，阴山下。天似穹庐，笼盖四野。天苍苍，野茫茫。风吹草低见牛羊。'],
  [
    '饮酒·其五',
    '陶渊明',
    '结庐在人境，而无车马喧。问君何能尔，心远地自偏。采菊东篱下，悠然见南山。山气日夕佳，飞鸟相与还。此中有真意，欲辨已忘言。',
  ],
  [
    '归园田居·其三',
    '陶渊明',
    '种豆南山下，草盛豆苗稀。晨兴理荒秽，带月荷锄归。道狭草木长，夕露沾我衣。衣沾不足惜，但使愿无违。',
  ],
  ['雪梅·其一', '卢梅坡', '梅雪争春未肯降，骚人阁笔费评章。梅须逊雪三分白，雪却输梅一段香。'],
  ['洛神赋', '曹植', '翩若惊鸿，婉若游龙。荣曜秋菊，华茂春松。'],
  ['离骚', '屈原', '路曼曼其修远兮，吾将上下而求索。'],
];

const earlyCollections = new Map([
  ['蒙学__tangshisanbaishou.json', { familiar: true }],
  ['蒙学__qianjiashi.json', { familiar: true }],
  ['曹操诗集__caocao.json', { author: '曹操' }],
  ['诗经__shijing.json', {}],
  ['楚辞__chuci.json', {}],
  ['纳兰性德__纳兰性德诗集.json', {}],
  ['五代诗词__nantang__poetrys.json', { familiar: true }],
  ['蒙学__guwenguanzhi.json', { excerpts: true }],
  ['元曲__yuanqu.json', {}],
]);

// The local 千家诗 edition uses different attributions for these two school classics.
// Use the identities in the collected Song poems and current school readings.
const correctedAnthologyAttributions = new Map([
  ['毕竟西湖六月中', '杨万里'],
  ['绿遍山原白满川', '翁卷'],
]);
const selectedAuthors = new Set(
  '李白 杜甫 王维 白居易 孟浩然 刘禹锡 柳宗元 韩愈 李商隐 杜牧 王昌龄 王之涣 高适 岑参 李贺 张九龄 韦应物 温庭筠 元稹 孟郊 李绅 王建 贺知章 骆宾王 宋之问 陈子昂 王勃 李峤 李益 韦庄 王安石 苏轼 陆游 范成大 杨万里 欧阳修 黄庭坚 朱熹 文天祥 叶绍翁 林升 翁卷 雷震 陆凯 李清照 辛弃疾 秦观 柳永 周邦彦 姜夔 晏殊 晏几道 张先 岳飞 范仲淹 吴文英 张孝祥 蒋捷 王观 马致远 张养浩 关汉卿 白朴 张可久'.split(
    ' ',
  ),
);

const records = [];
const signatures = new Set();
const quotas = new Map();
const foundAnchors = new Set();
function add(work, familiar, source) {
  const signature = `${work.author}|${work.lines.join('|')}`;
  if (signatures.has(signature)) return;
  signatures.add(signature);
  records.push({ ...work, familiar, ...(source ? { source } : {}) });
}

for (const [title, author, content] of curated)
  for (const lines of orderedClauses([content])) add({ title, author, lines }, true);

const fileNames = await readdir(sourceDir);
for (const file of earlyCollections.keys())
  assert(fileNames.includes(file), `Missing source file: ${file}`);
const selected = fileNames
  .filter((file) => /^(全唐诗__poet\.(?:tang|song)|宋词__ci\.song)\.\d+\.json$/u.test(file))
  .sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }));

for (const file of [...earlyCollections.keys(), ...selected]) {
  const collection = earlyCollections.get(file);
  const source = file.replaceAll('__', '/');
  const genre = file.startsWith('宋词') ? '词' : file.startsWith('元曲') ? '曲' : '诗';
  const works = readWorks(JSON.parse(await readSource(file)), collection?.author);
  for (const work of works) {
    if (collection?.excerpts && !['滕王阁序', '前赤壁赋', '赤壁赋'].includes(work.title)) continue;
    if (file === '蒙学__qianjiashi.json') {
      const author = correctedAnthologyAttributions.get(work.lines[0]);
      if (author && work.author !== author) continue;
    }
    const anchor = work.lines.find((line) => familiarKeys.has(`${work.author}|${line}`));
    const familiar = Boolean(anchor || collection?.familiar || collection?.excerpts);
    if (anchor) {
      const key = `${work.author}|${anchor}`;
      foundAnchors.add(key);
      work.title = familiarKeys.get(key);
    }
    if (collection?.excerpts) {
      if (work.author.includes('王勃')) work.author = '王勃';
      if (work.author.includes('苏轼')) work.author = '苏轼';
      if (work.title === '前赤壁赋') work.title = '赤壁赋';
    }
    if (!collection || file === '元曲__yuanqu.json') {
      const key = `${genre}|${work.author}`;
      const count = quotas.get(key) ?? 0;
      const limit = genre === '曲' ? 30 : 100;
      if (!familiar && (!selectedAuthors.has(work.author) || count >= limit)) continue;
      if (!familiar) quotas.set(key, count + 1);
    }
    add(work, familiar, source);
  }
}

records.sort((a, b) => Number(b.familiar) - Number(a.familiar));
const statistics = {
  works: records.length,
  lines: new Set(records.flatMap(({ lines }) => lines)).size,
  familiarWorks: records.filter(({ familiar }) => familiar).length,
};
assert(statistics.works >= 4000 && statistics.lines >= 20000, 'Incomplete Feihualing corpus');
const corpus = {
  source: { url: sourceRoot, commit: snapshot, license: 'MIT', openccVersion },
  statistics,
  records,
};
await writeFile(join(dataDir, 'feihualing-corpus.json'), JSON.stringify(corpus) + '\n');
await writeFile(
  join(dataDir, 'feihualing-characters.json'),
  JSON.stringify(Object.fromEntries(characters)) + '\n',
);
console.log(JSON.stringify({ ...statistics, familiarAnchors: foundAnchors.size }, null, 2));
