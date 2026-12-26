# 青石拱桥母版

- 来源：用户上传 `20261226160659_21c969c1.glb`。原文件保留在用户 Downloads 中，未将 66 MB 原件复制进网站静态目录。
- 网站资产：`public/poetry/landmarks/archetypes/stone-bridge.glb`，1,779,872 字节、32,000 个三角面。
- 沿 X 轴通行，桥头位于 ±X；归一化长边约 1.85，桥洞朝向 ±Z。保留原模型的桥洞、台阶及栏杆，没有添加实心地基。
- 按地图符号复用于枫桥及其他明确的桥类地点；沿用原地名、坐标与附近参考落点说明，不将桥母版作为各历史桥梁的精确复原。
- 配置入口：`lib/poetry/landmark-archetypes.ts`。默认比例 0.52，偏航 0.12，聚焦距离 7.2、俯角 24°。停靠点设于桥头外侧。
- 地形支撑采样限于两端桥台，中心桥洞不添加接地阴影片。

重新制作：

```powershell
& 'C:\Program Files\Blender Foundation\Blender 4.5\blender.exe' --background `
  --python scripts/prepare-landmark-glb.py -- `
  'C:\Users\ASUS\Downloads\20261226160659_21c969c1.glb' `
  "$PWD\public\poetry\landmarks\archetypes\stone-bridge.glb" `
  "$PWD\design\landmarks\archetypes\stone-bridge\preview.png" 32000 1.85 bridge
```
