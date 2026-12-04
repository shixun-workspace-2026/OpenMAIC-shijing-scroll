export const commands = ['月', '花', '水'] as const;
export type Command = (typeof commands)[number];
export type VerseRecord = readonly [text: string, author: string, title: string];
const verses: readonly VerseRecord[] = [
  ['床前明月光', '李白', '静夜思'],
  ['举头望明月', '李白', '静夜思'],
  ['明月出天山', '李白', '关山月'],
  ['月落乌啼霜满天', '张继', '枫桥夜泊'],
  ['海上生明月', '张九龄', '望月怀远'],
  ['海上明月共潮生', '张若虚', '春江花月夜'],
  ['江清月近人', '孟浩然', '宿建德江'],
  ['明月松间照', '王维', '山居秋暝'],
  ['明月何时照我还', '王安石', '泊船瓜洲'],
  ['明月几时有', '苏轼', '水调歌头'],
  ['月是故乡明', '杜甫', '月夜忆舍弟'],
  ['月出惊山鸟', '王维', '鸟鸣涧'],
  ['花落知多少', '孟浩然', '春晓'],
  ['人面桃花相映红', '崔护', '题都城南庄'],
  ['牧童遥指杏花村', '杜牧', '清明'],
  ['采得百花成蜜后', '罗隐', '蜂'],
  ['不是花中偏爱菊', '元稹', '菊花'],
  ['柳暗花明又一村', '陆游', '游山西村'],
  ['桃花潭水深千尺', '李白', '赠汪伦'],
  ['感时花溅泪', '杜甫', '春望'],
  ['无可奈何花落去', '晏殊', '浣溪沙'],
  ['还来就菊花', '孟浩然', '过故人庄'],
  ['竹外桃花三两枝', '苏轼', '惠崇春江晚景'],
  ['春风花草香', '杜甫', '绝句'],
  ['仍怜故乡水', '李白', '渡荆门送别'],
  ['行到水穷处', '王维', '终南别业'],
  ['水面初平云脚低', '白居易', '钱塘湖春行'],
  ['水光潋滟晴方好', '苏轼', '饮湖上初晴后雨'],
  ['树阴照水爱晴柔', '杨万里', '小池'],
  ['春江水暖鸭先知', '苏轼', '惠崇春江晚景'],
  ['春来江水绿如蓝', '白居易', '忆江南'],
  ['水随天去秋无际', '辛弃疾', '水龙吟·登建康赏心亭'],
  ['门前流水尚能西', '苏轼', '浣溪沙·游蕲水清泉寺'],
  ['桃花流水鳜鱼肥', '张志和', '渔歌子'],
  ['所谓伊人', '佚名', '蒹葭'],
  ['在水一方', '佚名', '蒹葭'],
];
export function normalizeLine(text: string) {
  return text
    .normalize('NFKC')
    .replace(/[\s\p{P}\p{S}]/gu, '')
    .replace(
      /[來頭舉故鄉臺陽陰遠盡還溫處絕後風長間時聲曉聞飛鳥雲兩滿羅壓潑靜潑倉萬詠點憶樹]/g,
      (c) => {
        const traditional =
          '來頭舉故鄉臺陽陰遠盡還溫處絕後風長間時聲曉聞飛鳥雲兩滿羅壓潑靜潑倉萬詠點憶樹';
        const simplified =
          '来头举故乡台阳阴远尽还温处绝后风长间时声晓闻飞鸟云两满罗压泼静泼仓万咏点忆树';
        return simplified[traditional.indexOf(c)] ?? c;
      },
    );
}
export function availableVerses(command: Command, used: readonly VerseRecord[]) {
  const seen = new Set(used.map(([line]) => line));
  return verses.filter(([line]) => line.includes(command) && !seen.has(line));
}
export function judgeVerse(command: Command, input: string, used: readonly VerseRecord[]) {
  const normalized = normalizeLine(input);
  if (!normalized.includes(command)) return { error: `这句没有「${command}」字，请换一句。` };
  const verse = verses.find(([line]) => line === normalized);
  if (!verse) return { error: '本局尚未收录这一句，可换一句或查看提示。' };
  if (used.some(([line]) => line === verse[0])) return { error: '这一句已经用过了，请换一句。' };
  return { verse };
}
