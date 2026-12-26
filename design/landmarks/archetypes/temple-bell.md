# 寒山寺：寺院殿堂母版

参考图：`temple-bell-ref.png`（2026-12-25）。

来源模型：本机下载的 `20261225211210_830b95be.glb`，与参考图对应的殿堂、前置钟架和香炉结构。原文件约 69.8 MB，保留在下载目录。

使用现有 Blender 4.5 流程 `scripts/prepare-landmark-glb.py` 处理：主网格减面至 28000 面、压缩贴图、统一坐标与尺寸、增加嵌入式地基。输出 `public/poetry/landmarks/archetypes/temple-bell.glb`（1569760 字节）。

预览：`temple-bell-preview.png`。

接入 `hanshan-landmark.ts`，沿用寒山寺的地点 ID、坐标、模型交互和相机聚焦入口。旧版 `hanshan-v1.json` 保留作备份。
