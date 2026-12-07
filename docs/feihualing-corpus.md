# 飞花令句库

`data/feihualing-corpus.json` 按作品存作者、篇名、原诗顺序中的简体分句和所属源文件。常见篇目、《唐诗三百首》《千家诗》和长卷十位诗人的代表作优先进入常用池，其他诗词作为可判定答案。应用读取这份成品即可使用，无需初始化诗词数据库。

## 源数据

- 文本主体来自项目 `poetry-library` 已随附的中华古诗词数据快照 `b8594f81a89752241442f2ce267d6f66f96704ee`。源文件保留在句库记录的 `source` 字段。授权文件随原语料保留在 `poetry-library/LICENSE-chinese-poetry`。 [固定版本和 MIT 授权](https://github.com/chinese-poetry/chinese-poetry/blob/b8594f81a89752241442f2ce267d6f66f96704ee/LICENSE)
- 转换使用随项目保存的 OpenCC `ver.1.1.9` `TSCharacters` 和 `TSPhrases`，取各词条首选映射。生成的 `data/feihualing-characters.json` 用于繁简混输的单字转换。原授权文件位于 `poetry-library/LICENSE-OpenCC`。 [OpenCC 授权](https://github.com/BYVoid/OpenCC/blob/ver.1.1.9/LICENSE)
- 脚本中少量补录保留流传的古诗词正文与已核对的常见异文，例如《村居》的教材文本、《墨梅》的题画本和曹植《洛神赋》的长卷节选。 [教育部《生活语文》课程标准](https://www.moe.gov.cn/srcsite/A06/s3331/201612/W020161213303084709835.pdf#page=31) · [故宫博物院《元五家合绘》](https://www.dpm.org.cn/collection/paint/228508.html) · [《洛神赋》原文](https://zh.wikisource.org/zh-hant/%E6%B4%9B%E7%A5%9E%E8%B3%A6)

## 重建

在项目目录运行 `node scripts/build-feihualing-corpus.mjs`。脚本读取已下载的快照及原始词典，生成两份 JSON 并输出篇目和去重句数。也可以把同版本的语料目录作为第一个参数。重建在本地完成，无需联网。

录入新篇目时，注明作者和出处，保持原句顺序。不同版本单独保留，避免跨版本拼接上下句。含校勘符号、缺字和非正文的内容会截断可连续匹配的段落。
