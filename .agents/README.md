# 项目 Agent 技能目录

本目录存放项目级技能。技能正文统一位于 `skills/<技能名>/SKILL.md`；本文件提供中文分类索引。

## Shopify 开发规范

| 技能 | 用途 |
| --- | --- |
| [shopify-development-standards](skills/shopify-development-standards/SKILL.md) | Shopify 主题、Section、Block 的开发、UI、SEO 与验收规范 |

该技能随附 `references/` 规范资料、`assets/acceptance-record.md` 验收模板，以及 `agents/openai.yaml` 界面配置。这些文件属于技能内部结构，统一保留在该技能目录内。

## 基础动画

| 技能 | 用途 |
| --- | --- |
| [gsap-core](skills/gsap-core/SKILL.md) | Tween、缓动、交错动画、响应式与减少动态效果设置 |
| [gsap-timeline](skills/gsap-timeline/SKILL.md) | 多步骤动画编排、时间位置、标签与播放控制 |
| [gsap-utils](skills/gsap-utils/SKILL.md) | 数值限制、范围映射、插值与数组辅助方法 |

## 滚动、插件与性能

| 技能 | 用途 |
| --- | --- |
| [gsap-scrolltrigger](skills/gsap-scrolltrigger/SKILL.md) | 滚动触发、视差、固定元素与滚动进度动画 |
| [gsap-plugins](skills/gsap-plugins/SKILL.md) | 插件注册、SplitText、Flip、SVG 与其他插件 |
| [gsap-performance](skills/gsap-performance/SKILL.md) | 动画卡顿排查、布局读写与渲染性能优化 |

## 框架集成

| 技能 | 用途 |
| --- | --- |
| [gsap-react](skills/gsap-react/SKILL.md) | React / Next.js 的 useGSAP、作用域与清理 |
| [gsap-frameworks](skills/gsap-frameworks/SKILL.md) | Vue / Nuxt / Svelte 等框架的生命周期与清理 |

## 查阅顺序

- Shopify 主题开发与验收：先查 `shopify-development-standards`，再按任务选择动画技能。
- 普通 DOM 动画：先查 `gsap-core`；需要编排时再查 `gsap-timeline`。
- 滚动动画：结合 `gsap-core` 和 `gsap-scrolltrigger`。
- 动画卡顿：结合对应动画技能和 `gsap-performance`。
- React、Vue 或 Svelte：按实际技术栈查阅框架技能。

## 维护约定

- 保持 `skills/<技能名>/SKILL.md` 的目录结构，分类通过本索引表达。
- 通过安装工具管理的 8 个 GSAP 技能，其来源、版本及校验信息记录在根目录的 [skills-lock.json](../skills-lock.json)。Shopify 开发规范为项目维护技能，不在该锁文件中。
- 更新第三方技能时同步维护锁文件；项目补充说明放在本索引，避免直接修改第三方技能正文造成版本偏差。
- 新增或移除技能时，同步更新本索引并检查相关引用。
- 某些技能正文提及上游 `examples/` 目录；当前本地安装仅包含 `SKILL.md`，这些示例目录未随附。
