#!/usr/bin/env python3
"""
【模块职责】生成答辩逐字演讲稿（Markdown 版 + 易读可打印 Word .docx 版），覆盖 P1–P12 全员接力串词、3 分钟现场演示台词及 Q&A 速答卡
【负责成员】张林杰
"""
import json
from pathlib import Path
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Cm, Pt, RGBColor

ROOT = Path(__file__).resolve().parent.parent
DOCS_DIR = ROOT / "docs"
CFG_PATH = DOCS_DIR / "team-config.json"
OUT_MD = DOCS_DIR / "面向校园社团的活动场地预约与冲突管理系统-答辩演讲稿.md"
OUT_DOCX = DOCS_DIR / "面向校园社团的活动场地预约与冲突管理系统-答辩演讲稿.docx"

FONT_CN = "PingFang SC"
FONT_BODY = "Songti SC"

SPEECH_SLIDES = [
    {
        "page": "P1",
        "title": "封面开场",
        "speaker": "樊军政（组长）",
        "duration": "约 20 秒",
        "cue": "展示封面页，指向右侧 PC + 手机端实测界面预览图",
        "text": (
            "各位老师、评委同学大家好！我们是数据科学与工程学院大数据 2 班「伍贰伍」小组，我是组长樊军政。"
            "今天我们汇报的大作业是《面向校园社团的活动场地预约与冲突管理系统》。"
            "这套系统已经完成了前后端开发、双端适配、全量测试以及公网在线部署，大家用手机也能直接打开体验。"
            "接下来先由我介绍项目背景和总体架构。"
        ),
        "handoff": "（翻到 P2）",
    },
    {
        "page": "P2",
        "title": "选题背景、业务痛点与系统边界",
        "speaker": "樊军政（组长）",
        "duration": "约 35 秒",
        "cue": "先点左侧 01–04 四个痛点卡，再手势引向右侧五大建设目标与边界约定",
        "text": (
            "在校园里，社团借活动室和报告厅经常靠微信群接龙或者人工记表，很容易出现四个问题："
            "第一，大家看不到实时空闲，反复问管理员；第二，高峰期容易审批撞车造成超卖；"
            "第三，待审批积压或者场地临时维修时容易漏通知；第四，学期末统计占用率没有统一标准。"
            "针对这些痛点，我们确定了「自主查询、零重叠强一致、全程留痕、冲突推荐、精准统计」五大目标，"
            "并明确聚焦在单校区免费场地、单次 1 到 4 小时不跨日预约的边界内，把核心功能做扎实。"
        ),
        "handoff": "（翻到 P3）",
    },
    {
        "page": "P3",
        "title": "总体技术架构与数据库硬约束建模",
        "speaker": "樊军政（组长）",
        "duration": "约 35 秒",
        "cue": "从上往下指左侧四层架构图，再点右侧 14 张表与 7 个触发器",
        "text": (
            "系统采用标准前后端分离架构：前端用 React 和 Vite，后端基于 Node.js 22 原生标准库实现零第三方运行时依赖，"
            "确保在任何老师的电脑上都能直接启动。数据层采用 SQLite 3 WAL 模式，由我们组技术负责张林杰设计了 14 张核心表和 7 个数据库底层触发器，"
            "从存储底层锁死时间重叠和审计篡改风险；未来如果迁移到 PostgreSQL，也能用范围排他约束无缝替换。"
            "下面有请张林杰介绍他负责的并发防重和冲突推荐核心模块。"
        ),
        "handoff": "（移交张林杰，翻到 P4）",
    },
    {
        "page": "P4",
        "title": "核心模块（一）：三层防重并发引擎、冲突推荐与自动结算",
        "speaker": "张林杰（技术负责）",
        "duration": "约 30 秒",
        "cue": "指着上方三道保险流程图，顺带点一下左下角的 12:00 首尾相接时间轴",
        "text": (
            "老师好，我是张林杰，主要负责防重预约、冲突推荐和状态自动结算。核心就做了三件事："
            "第一，为了防止大家同时抢一个场地撞车，我们做了「防重复点击 + 排队写库 + 数据库底层拦截」三道保护；"
            "像左下角时间轴展示的，上一场 12 点结束、下一场 12 点开始也可以无缝衔接；"
            "第二，如果刚好撞车了，系统会推荐未来 7 天里最多 3 个空余方案，只推荐不锁坑，点选后再重新校验；"
            "第三，过期没审批或超时没签到的单据会自动失效并释放场地。"
            "下面请赖志鹏同学介绍前端界面与交互设计。"
        ),
        "handoff": "（移交赖志鹏，翻到 P5）",
    },
    {
        "page": "P5",
        "title": "核心模块（二）：前端校园门户与双端三级钻取",
        "speaker": "赖志鹏",
        "duration": "约 40 秒",
        "cue": "依次指向桌面 L1 首页、L3 预约表单和右侧手机真机框",
        "text": (
            "各位老师好，我是赖志鹏，负责前端校园门户和双端交互体验。界面采用华师校园海蓝规范，"
            "构建了「场馆双列首页 → 场地详情与自适应时段网格 → 预约填写表单」三级钻取页面。"
            "重点解决了三个体验问题：一是隐私脱敏，普通同学查看时间表只能看到「已占用」，看不到无关社团详情；"
            "二是防误操作，报错精确高亮到具体字段，取消、停用等高危操作统一弹窗二次确认；"
            "三是双端自适应，右侧手机真机图可以看到 390 宽度下零横向滚动，底部还有「首页、预约、消息、我的」四栏导航。"
            "下面请江南同学介绍权限安全与场地维护模块。"
        ),
        "handoff": "（移交江南，翻到 P6）",
    },
    {
        "page": "P6",
        "title": "核心模块（三）：RBAC 实时鉴权、审批台与场地停用",
        "speaker": "江南",
        "duration": "约 40 秒",
        "cue": "对比左右两张界面图，重点指出「本人申请不可自批」提示与停用预览",
        "text": (
            "大家好，我是江南，负责账号认证、实时鉴权、审批工作台和场地维护。"
            "系统登录采用 scrypt 密码哈希和连续失败 5 次限流，会话 30 分钟滑动失效；每次请求都会实时查库核验角色和所管场地，权限修改下一次请求立刻生效。"
            "职责上严格隔离：系统管理员不自动拥有审批权，双角色管理员哪怕管着这个场地也绝对不能批自己的申请。"
            "右图是场地停用维护，执行停用前必须先预览受影响的预约列表，确认后在同一事务内批量取消并发送通知；如果场地正在签到使用，会直接阻断普通停用。"
            "下面请组长樊军政介绍签到、通知与统计口径。"
        ),
        "handoff": "（移交樊军政，翻到 P7）",
    },
    {
        "page": "P7",
        "title": "核心模块（四）：核验签到、站内通知与统计口径",
        "speaker": "樊军政（组长）",
        "duration": "约 35 秒",
        "cue": "指向左下角占用率公式框，再点出右侧签到窗口和通知重试",
        "text": (
            "这一部分由我负责，包括核验签到、站内通知和统计报表。首先是双闭签到窗口，活动开始前 15 分钟到开始后 15 分钟内可以签到，"
            "重复签到幂等处理，超时 1 秒自动记为未到场。其次是占用率统计口径，分子取区间内有效占用分钟，分母用每日开放时段减去停用区间的差集，"
            "避免多段停用重复扣减，分母为 0 显示「不适用」，支持导出带 UTF-8 BOM 的 CSV。"
            "最后，站内通知同事务落库，哪怕投递失败也不会回滚审批结果，后台还可以一键重试。"
        ),
        "handoff": "（翻到 P8，准备现场演示）",
    },
    {
        "page": "P8",
        "title": "现场作品演示动线（Live Demo）",
        "speaker": "全员协同（樊军政引导）",
        "duration": "约 2–3 分钟",
        "cue": "切换浏览器打开线上地址或本地服务，按 4 步演示",
        "text": (
            "接下来我们用 2 到 3 分钟做一个完整现场演示（详细点击步骤见下文「三、现场作品演示实操台词」）："
            "依次演示学生端冲突推荐、双角色禁止自批与审批、停用预览与统计 CSV 导出，以及审计日志和 14 项自动化测试一键执行。"
            "演示完毕后，有请张林杰汇报自动化验收测试和压测结果。"
        ),
        "handoff": "（演示结束，移交张林杰，翻到 P9）",
    },
    {
        "page": "P9",
        "title": "自动化验收测试结果（14 / 14 PASS）",
        "speaker": "张林杰（技术负责）",
        "duration": "约 20 秒",
        "cue": "指着顶部绿色 PASS 战报横幅和 TC03 并发项",
        "text": (
            "这是自动化验收结果。我们把需求里的全部核心场景写成了 14 项自动化测试，运行 npm test 两秒就能跑完，"
            "14 项全部通过、0 失败，重点验证了 20 个人同时抢一个时段只会成功 1 个，以及各种越权、自批和时间边界都不会出错。"
        ),
        "handoff": "（翻到 P10）",
    },
    {
        "page": "P10",
        "title": "万级并发压测与容灾恢复实测",
        "speaker": "张林杰（技术负责）",
        "duration": "约 20 秒",
        "cue": "扫过上方 4 张大数字卡片和左下角对比柱状条",
        "text": (
            "最后看性能压测和容灾演练：我们在 50 个场地、500 个账号、1 万条预约的数据量下，用 50 并发压测了 30 秒，"
            "一共处理 8 万多次请求，每秒吞吐 2,741 次、95% 请求在 21 毫秒内返回，远低于 2 秒的验收要求，0 错误、0 撞车；"
            "物理删库恢复演练也只用了 31 毫秒就完整恢复并通过完整性校验。"
        ),
        "handoff": "（翻到 P11）",
    },
    {
        "page": "P11",
        "title": "小组分工协作与工作量明细",
        "speaker": "樊军政（组长）",
        "duration": "约 20 秒",
        "cue": "展示 4 人完整分工表",
        "text": (
            "这是我们小组四位成员的任务分工和源码交付明细，整体工作量均衡、边界清晰：我负责统筹、网关与签到统计通知，"
            "张林杰作为技术负责主攻数据库、防重并发引擎、推荐算法与测试压测部署，赖志鹏负责前端双端门户，江南负责认证鉴权与审批运维，"
            "核心逻辑均经过交叉复核。"
        ),
        "handoff": "（翻到 P12）",
    },
    {
        "page": "P12",
        "title": "致谢与 Q&A",
        "speaker": "樊军政（组长代表全组）",
        "duration": "约 10 秒",
        "cue": "面向评委老师致意，随时准备翻到附录 A1–A3 回答技术追问",
        "text": (
            "以上是我们「伍贰伍」小组的全部汇报内容，感谢陈纪龙老师和各位评委同学的聆听，欢迎各位老师提问指正！"
        ),
        "handoff": "（进入提问环节）",
    },
]

DEMO_STEPS = [
    (
        "场景 1：隐私脱敏与冲突推荐（赖志鹏操作，约 45 秒）",
        [
            "打开登录页（展示新版「通知公告」界面），点击快捷账号 student1 一键填入并登录。",
            "在首页点击「学生活动中心 101 室」卡片进入 L2 详情页，指出他人占用的时段仅显示「已占用」，隐藏具体活动详情。",
            "点击「进入填写预约申请」进入 L3 表单，故意选择已被占用的时段（后天 10:00–12:00）提交 → 触发 409 冲突并在右侧弹出最多 3 个推荐方案。",
            "点击任意推荐方案的「采用此方案并重填表单」，再次提交成功生成 RSV-* 预约编号。",
        ],
    ),
    (
        "场景 2：禁止自批与审批流转（江南操作，约 40 秒）",
        [
            "退出后使用 dual_admin 登录，打开「审批工作台」，指出本人提交的申请右侧明确显示「本人申请不可自批」。",
            "切换使用 admin_a 登录，在「审批工作台」点击批准刚才 student1 提交的申请（或演示填写原因驳回）。",
        ],
    ),
    (
        "场景 3：停用预览与统计导出（樊军政操作，约 35 秒）",
        [
            "在「场地维护」选择 V101，填好临时停用时段点击「检查受影响预约并预览停用」，展示影响清单弹窗。",
            "切换到「签到与统计 → 场地使用统计与导出」，展示占用率指标并点击「导出汇总 CSV」。",
        ],
    ),
    (
        "场景 4：不可篡改审计与自动化测试（张林杰操作，约 25 秒）",
        [
            "使用 sysadmin 登录进入「系统管理 → 审计日志」，展示所有关键操作的全链路追踪记录。",
            "切到终端执行 npm test，现场展示 2 秒内跑通 14/14 全部绿勾。",
        ],
    ),
]

QA_CARDS = [
    (
        "Q1：20 个人同时抢同一个场地同一个时段，怎么保证绝不双重占用？",
        "张林杰",
        "附录 A1",
        "我们做了三道保护：第一道在请求前带上唯一幂等键防连点重发；第二道写入全走 SQLite BEGIN IMMEDIATE 排他写事务排队执行；第三道在 occupancies 占用表挂了底层触发器检查区间重叠，一旦撞车直接抛出异常回滚，20 并发抢占实测只成功 1 个。",
    ),
    (
        "Q2：如果后台定时任务刚好卡住或延迟了几十秒，过期单据会被管理员误批吗？",
        "张林杰",
        "附录 A3",
        "不会。除了后台每 30 秒扫描一次外，所有审批、取消、提交和查询可用性的事务内部，都会先顺手结算一次到期记录；而且审批接口本身也校验当前时间是否小于审批截止时间，到期一秒都不会被误批。",
    ),
    (
        "Q3：场地停用后来提前恢复了，为什么不把之前取消的预约自动恢复？",
        "江南",
        "业务规则",
        "因为停用通知发出去以后，原社团很可能已经改约了其他场地或调整了活动时间，如果自动恢复反而会制造二次冲突，所以系统只释放停用时段，需要时由社团重新申请。",
    ),
    (
        "Q4：系统管理员权限最高，可以直接帮社团审批预约吗？改完权限多久生效？",
        "江南",
        "附录 A2",
        "不能。按照职责分离原则，系统管理员只管账号、角色、参数和审计日志，不自动拥有场地审批权；而且每次请求都会实时查库确认角色与所管场地，撤销权限后下一次请求立即返回 403。",
    ),
    (
        "Q5：场地使用率的分母是怎么计算的？如果停用时间和非开放时间重叠会扣多吗？",
        "樊军政",
        "P7 幻灯片",
        "不会扣多。我们用每日有效开放时段和生效中的停用区间做严格区间差集，哪怕多个停用区间互相重叠或者超出开放时间，也只扣掉真正落在开放时间内的那部分；如果全天都停用分母为 0，页面会显示「不适用」。",
    ),
    (
        "Q6：14 项测试和 50 并发压测都是真实跑出来的吗？怎么现场复现？",
        "张林杰",
        "P9–P10",
        "全部是本地真实跑出来的。终端运行 npm test 两秒跑完 14 项全流程验收测试；运行 npm run drill 31 毫秒完成删库恢复演练；运行 npm run load-test 即可复现 50 并发压测。",
    ),
]


def set_run_font(run, cn_font=FONT_BODY, size_pt=12, bold=False, color=None):
    run.font.name = cn_font
    run._element.rPr.rFonts.set(qn("w:eastAsia"), cn_font)
    run.font.size = Pt(size_pt)
    run.font.bold = bold
    if color:
        run.font.color.rgb = color


def set_cell_shading(cell, fill_hex):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>')
    tcPr.append(shd)


def set_table_borders(table):
    tblPr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        '<w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
        '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
        '<w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
        '<w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
        '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
        '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
        "</w:tblBorders>"
    )
    tblPr.append(borders)


def add_left_bar_box(doc, header_line, sub_line, body_line, handoff_line, bar_hex="1B4F9C", bg_hex="F8FAFC"):
    tbl = doc.add_table(rows=1, cols=1)
    tbl.autofit = False
    tbl.columns[0].width = Cm(16.2)
    cell = tbl.cell(0, 0)
    cell.width = Cm(16.2)
    set_cell_shading(cell, bg_hex)
    tcPr = cell._tc.get_or_add_tcPr()
    borders = parse_xml(
        f'<w:tcBorders {nsdecls("w")}>'
        f'<w:left w:val="single" w:sz="24" w:space="0" w:color="{bar_hex}"/>'
        '<w:top w:val="single" w:sz="4" w:space="0" w:color="DCE3EC"/>'
        '<w:right w:val="single" w:sz="4" w:space="0" w:color="DCE3EC"/>'
        '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="DCE3EC"/>'
        "</w:tcBorders>"
    )
    tcPr.append(borders)
    mar = parse_xml(
        f'<w:tcMar {nsdecls("w")}>'
        '<w:top w:w="120" w:type="dxa"/>'
        '<w:bottom w:w="120" w:type="dxa"/>'
        '<w:left w:w="180" w:type="dxa"/>'
        '<w:right w:w="160" w:type="dxa"/>'
        "</w:tcMar>"
    )
    tcPr.append(mar)

    p1 = cell.paragraphs[0]
    p1.paragraph_format.space_before = Pt(0)
    p1.paragraph_format.space_after = Pt(3)
    r1 = p1.add_run(header_line)
    set_run_font(r1, cn_font=FONT_CN, size_pt=12, bold=True, color=RGBColor(22, 58, 112))

    p2 = cell.add_paragraph()
    p2.paragraph_format.space_before = Pt(0)
    p2.paragraph_format.space_after = Pt(5)
    r2 = p2.add_run(f"【动作/指屏】{sub_line}")
    set_run_font(r2, cn_font=FONT_CN, size_pt=10, bold=False, color=RGBColor(100, 116, 139))

    p3 = cell.add_paragraph()
    p3.paragraph_format.space_before = Pt(0)
    p3.paragraph_format.space_after = Pt(4)
    p3.paragraph_format.line_spacing = 1.38
    r3 = p3.add_run(f"“{body_line}”")
    set_run_font(r3, cn_font=FONT_BODY, size_pt=12, bold=False, color=RGBColor(15, 23, 42))

    p4 = cell.add_paragraph()
    p4.paragraph_format.space_before = Pt(0)
    p4.paragraph_format.space_after = Pt(0)
    r4 = p4.add_run(f"【翻页衔接】{handoff_line}")
    set_run_font(r4, cn_font=FONT_CN, size_pt=10, bold=True, color=RGBColor(15, 123, 83))

    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_before = Pt(0)
    spacer.paragraph_format.space_after = Pt(4)


def build_markdown(cfg):
    members_str = "、".join([f"{m['name']}（{m['role']}）" for m in cfg["members"]])
    lines = [
        f"# 《{cfg['title']}》答辩演讲稿",
        "",
        f"> 学院 / 班级：{cfg['school']} · {cfg['college']} · {cfg['className']}「{cfg['groupName']}」小组  ",
        f"> 成员：{members_str} | 指导教师：{cfg['teacher']}  ",
        f"> 公网演示：{cfg.get('liveUrl', '')} | 配套 PPT：[面向校园社团的活动场地预约与冲突管理系统-答辩PPT.pptx](./面向校园社团的活动场地预约与冲突管理系统-答辩PPT.pptx)",
        "",
        "---",
        "",
        "## 一、答辩接力总控表（总汇报约 5 分钟 + 演示 2.5 分钟）",
        "",
        "| 主讲人 | 负责页码 | 核心讲述内容 | 预计时长 |",
        "| :--- | :--- | :--- | :--- |",
        "| **樊军政（组长）** | P1–P3、P7、P11–P12 | 开场与痛点边界、架构总览、签到通知与统计口径、分工总结致谢 | 约 140 秒 |",
        "| **张林杰（技术负责）** | **P4、P9、P10** | **防重并发与推荐（大白话三点）、14/14 自动化测试战报、50 并发压测与 31ms 备恢** | **约 70 秒** |",
        "| **赖志鹏** | P5 | 前端校园门户、三级钻取、隐私脱敏与双端零横向滚动 | 约 40 秒 |",
        "| **江南** | P6 | 实时 RBAC 鉴权、禁止自批、停用影响预览与原子取消 | 约 40 秒 |",
        "",
        "---",
        "",
        "## 二、P1–P12 逐页口语化逐字稿",
        "",
    ]

    for s in SPEECH_SLIDES:
        lines.extend([
            f"### {s['page']} · {s['title']}（主讲：{s['speaker']}｜{s['duration']}）",
            f"- **动作/指屏提示**：{s['cue']}",
            f"- **逐字口播**：",
            f"  > {s['text']}",
            f"- **翻页衔接**：{s['handoff']}",
            "",
        ])

    lines.extend([
        "---",
        "",
        "## 三、现场作品演示实操台词（Live Demo · 2–3 分钟）",
        "",
    ])
    for title_d, steps_d in DEMO_STEPS:
        lines.append(f"### {title_d}")
        for idx, st in enumerate(steps_d, 1):
            lines.append(f"{idx}. {st}")
        lines.append("")

    lines.extend([
        "---",
        "",
        "## 四、评委高频 Q&A 极简速答卡",
        "",
    ])
    for q, who, ref, ans in QA_CARDS:
        lines.extend([
            f"### {q}",
            f"- **建议主答**：{who}（参考 PPT **{ref}**）",
            f"- **大白话快答**：{ans}",
            "",
        ])

    OUT_MD.write_text("\n".join(lines), encoding="utf-8")
    print(f"Generated Speech MD: {OUT_MD}")


def build_docx(cfg):
    doc = Document()
    sec = doc.sections[0]
    sec.top_margin = Cm(2.0)
    sec.bottom_margin = Cm(2.0)
    sec.left_margin = Cm(2.2)
    sec.right_margin = Cm(2.2)

    # 页眉页脚
    hdr = sec.header.paragraphs[0]
    hdr.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    rh = hdr.add_run(f"{cfg['className']}「{cfg['groupName']}」小组 · 答辩演讲稿")
    set_run_font(rh, cn_font=FONT_CN, size_pt=9, color=RGBColor(100, 116, 139))

    # 标题
    p_title = doc.add_paragraph()
    p_title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_title.paragraph_format.space_after = Pt(6)
    rt = p_title.add_run(f"《{cfg['title']}》\n答辩逐字演讲稿与演示脚本")
    set_run_font(rt, cn_font=FONT_CN, size_pt=18, bold=True, color=RGBColor(22, 58, 112))

    p_sub = doc.add_paragraph()
    p_sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_sub.paragraph_format.space_after = Pt(14)
    members_str = "、".join([f"{m['name']}（{m['role']}）" for m in cfg["members"]])
    rs = p_sub.add_run(
        f"{cfg['school']} · {cfg['college']} · {cfg['className']}「{cfg['groupName']}」小组（指导教师：{cfg['teacher']}）\n"
        f"成员：{members_str} | 在线演示：{cfg.get('liveUrl', '')}"
    )
    set_run_font(rs, cn_font=FONT_CN, size_pt=10.5, color=RGBColor(71, 85, 105))

    # 一、接力总控表
    h1 = doc.add_paragraph()
    h1.paragraph_format.space_before = Pt(4)
    h1.paragraph_format.space_after = Pt(6)
    rh1 = h1.add_run("一、答辩接力分工与时间总控表（张林杰仅讲 P4、P9、P10，约 70 秒）")
    set_run_font(rh1, cn_font=FONT_CN, size_pt=13.5, bold=True, color=RGBColor(22, 58, 112))

    tbl = doc.add_table(rows=5, cols=4)
    tbl.autofit = False
    set_table_borders(tbl)
    col_w = [Cm(3.4), Cm(2.8), Cm(7.6), Cm(2.4)]
    headers = ["主讲人", "负责页码", "核心讲述内容", "预计时长"]
    rows_data = [
        ["樊军政（组长）", "P1–P3, P7, P11–P12", "开场痛点、架构总览、签到通知统计口径、分工致谢", "约 140 秒"],
        ["张林杰（技术负责）", "P4, P9, P10", "防重并发与推荐（极简三点）、14/14 测试、50 并发压测与备恢", "约 70 秒"],
        ["赖志鹏", "P5", "前端校园门户、三级钻取、隐私脱敏与双端零横向滚动", "约 40 秒"],
        ["江南", "P6", "实时 RBAC 鉴权、禁止自批、停用影响预览与原子取消", "约 40 秒"],
    ]
    for r_idx, row_vals in enumerate([headers] + rows_data):
        for c_idx, val in enumerate(row_vals):
            cell = tbl.cell(r_idx, c_idx)
            cell.width = col_w[c_idx]
            if r_idx == 0:
                set_cell_shading(cell, "163A70")
            elif r_idx == 2:
                set_cell_shading(cell, "EEF4FC")
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(3)
            p.paragraph_format.space_after = Pt(3)
            r = p.add_run(val)
            set_run_font(
                r,
                cn_font=FONT_CN,
                size_pt=10.5,
                bold=(r_idx == 0 or (r_idx == 2 and c_idx == 0)),
                color=RGBColor(255, 255, 255) if r_idx == 0 else RGBColor(15, 23, 42),
            )

    # 二、逐页演讲稿
    h2 = doc.add_paragraph()
    h2.paragraph_format.space_before = Pt(14)
    h2.paragraph_format.space_after = Pt(6)
    rh2 = h2.add_run("二、P1–P12 逐页口语化逐字演讲稿（按主讲人色条区分）")
    set_run_font(rh2, cn_font=FONT_CN, size_pt=13.5, bold=True, color=RGBColor(22, 58, 112))

    for s in SPEECH_SLIDES:
        is_zlj = "张林杰" in s["speaker"]
        bar_hex = "0F7B53" if is_zlj else ("1B4F9C" if "樊军政" in s["speaker"] else "64748B")
        bg_hex = "EFFAF5" if is_zlj else "F8FAFC"
        add_left_bar_box(
            doc,
            f"{s['page']} · {s['title']}   |   主讲：{s['speaker']}（{s['duration']}）",
            s["cue"],
            s["text"],
            s["handoff"],
            bar_hex=bar_hex,
            bg_hex=bg_hex,
        )

    # 三、现场演示脚本
    h3 = doc.add_paragraph()
    h3.paragraph_format.space_before = Pt(10)
    h3.paragraph_format.space_after = Pt(6)
    rh3 = h3.add_run("三、现场作品演示实操台词（Live Demo · 2–3 分钟）")
    set_run_font(rh3, cn_font=FONT_CN, size_pt=13.5, bold=True, color=RGBColor(22, 58, 112))

    for title_d, steps_d in DEMO_STEPS:
        pt = doc.add_paragraph()
        pt.paragraph_format.space_before = Pt(4)
        pt.paragraph_format.space_after = Pt(2)
        rt = pt.add_run(title_d)
        set_run_font(rt, cn_font=FONT_CN, size_pt=11.5, bold=True, color=RGBColor(27, 79, 156))
        for idx, st in enumerate(steps_d, 1):
            ps = doc.add_paragraph()
            ps.paragraph_format.left_indent = Cm(0.5)
            ps.paragraph_format.space_before = Pt(1)
            ps.paragraph_format.space_after = Pt(2)
            ps.paragraph_format.line_spacing = 1.25
            rs = ps.add_run(f"{idx}. {st}")
            set_run_font(rs, cn_font=FONT_BODY, size_pt=11)

    # 四、Q&A 速答卡
    h4 = doc.add_paragraph()
    h4.paragraph_format.space_before = Pt(12)
    h4.paragraph_format.space_after = Pt(6)
    rh4 = h4.add_run("四、评委高频 Q&A 极简速答卡")
    set_run_font(rh4, cn_font=FONT_CN, size_pt=13.5, bold=True, color=RGBColor(22, 58, 112))

    for q, who, ref, ans in QA_CARDS:
        pq = doc.add_paragraph()
        pq.paragraph_format.space_before = Pt(5)
        pq.paragraph_format.space_after = Pt(2)
        rq = pq.add_run(f"{q}  [{who}主答 · 参考 {ref}]")
        set_run_font(rq, cn_font=FONT_CN, size_pt=11.5, bold=True, color=RGBColor(22, 58, 112))

        pa = doc.add_paragraph()
        pa.paragraph_format.left_indent = Cm(0.5)
        pa.paragraph_format.space_before = Pt(0)
        pa.paragraph_format.space_after = Pt(4)
        pa.paragraph_format.line_spacing = 1.25
        ra = pa.add_run(f"答：{ans}")
        set_run_font(ra, cn_font=FONT_BODY, size_pt=11)

    doc.save(str(OUT_DOCX))
    print(f"Generated Speech DOCX: {OUT_DOCX}")


def main():
    cfg = json.loads(CFG_PATH.read_text(encoding="utf-8"))
    build_markdown(cfg)
    build_docx(cfg)


if __name__ == "__main__":
    main()
