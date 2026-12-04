# Poetry data attribution

The search library imports the repository's body-text collections from
[chinese-poetry/chinese-poetry](https://github.com/chinese-poetry/chinese-poetry),
snapshot `b8594f81a89752241442f2ce267d6f66f96704ee`.
Collections include Tang and Song shi, Song ci, Five Dynasties ci, Yuan qu,
Shijing, Chuci, Lunyu, the supplied Four Books and Five Classics files,
Youmengying, primers, Cao Cao, Nalan Xingde, and the separate imperial Tang edition.
Author biographies, rank files, error reports and image assets are not literary
works and are excluded. The upstream Four Books and Five Classics directory
currently contains Daxue, Mengzi and Zhongyong; the label does not imply every
canonical book is present. Duplicate works in different collections and editions
are retained as source-specific records. Original text is retained;
simplified display/search forms are generated at import time. Text variants and
errors in the upstream collection may remain.

Import with `node --env-file=.env.local scripts/import-poetry-library.mjs`.
The script requires `DATABASE_URL`, writes its download cache and provenance
manifest to `../output/poetry-library` by default, and updates the app-owned
`poetry_library` PostgreSQL table in a transaction. It does not call AI providers.
Back up that table with the application's database.

## chinese-poetry license

The MIT License (MIT)

Copyright (c) 2016 JackeyGao

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

## Simplified text conversion

Import-time conversion uses the `TSCharacters` and `TSPhrases` dictionaries from
[OpenCC ver.1.1.9](https://github.com/BYVoid/OpenCC/tree/ver.1.1.9), licensed under
Apache-2.0. It uses their first-listed mappings, not the complete OpenCC pipeline.
The importer retains a copy of OpenCC's license with the local source cache.
No dictionary files are shipped in the web client. Original text remains available
beside the simplified text for comparison.
