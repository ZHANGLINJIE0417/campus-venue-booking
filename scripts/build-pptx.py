#!/usr/bin/env python3
"""
【模块职责】生成 12 页《软件工程》大作业答辩演示 PPTX（含真实系统截图、KPI 卡片及演讲者备注）
【负责成员】张林杰
"""
import json
from pathlib import Path
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

ROOT = Path(__file__).resolve().parent.parent
DOCS_DIR = ROOT / "docs"
ASSETS_DIR = DOCS_DIR / "assets"
SCREEN_DIR = DOCS_DIR / "screenshots"
CFG_PATH = DOCS_DIR / "team-config.json"
OUT_PPTX = DOCS_DIR / "面向校园社团的活动场地预约与冲突管理系统-答辩PPT.pptx"
CREST_IMG = ASSETS_DIR / "scnu-crest.png"

FONT_CN = "PingFang SC"

NAVY = RGBColor(15, 23, 42)       # #0F172A
BLUE = RGBColor(29, 78, 216)      # #1D4ED8
BLUE_LIGHT = RGBColor(239, 246, 255)
GREEN = RGBColor(5, 150, 105)     # #059669
GREEN_LIGHT = RGBColor(236, 253, 245)
AMBER = RGBColor(217, 119, 6)
RED = RGBColor(220, 38, 38)
BG = RGBColor(248, 250, 252)      # #F8FAFC
WHITE = RGBColor(255, 255, 255)
TEXT = RGBColor(15, 23, 42)
MUTED = RGBColor(71, 85, 105)
BORDER = RGBColor(203, 213, 225)


def set_bg(slide, color):
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = color


def add_rect(slide, left, top, width, height, fill_color, border_color=None, rounded=True):
    shape_type = MSO_SHAPE.ROUNDED_RECTANGLE if rounded else MSO_SHAPE.RECTANGLE
    shp = slide.shapes.add_shape(shape_type, Inches(left), Inches(top), Inches(width), Inches(height))
    shp.fill.solid()
    shp.fill.fore_color.rgb = fill_color
    if border_color:
        shp.line.color.rgb = border_color
        shp.line.width = Pt(1.0)
    else:
        shp.line.fill.background()
    if rounded and len(shp.adjustments) > 0:
        shp.adjustments[0] = 0.04
    return shp


def add_text_box(slide, left, top, width, height, text, font_size=14, bold=False, color=TEXT, align=PP_ALIGN.LEFT):
    tb = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.05)
    tf.margin_right = Inches(0.05)
    tf.margin_top = Inches(0.04)
    tf.margin_bottom = Inches(0.04)
    p = tf.paragraphs[0]
    p.alignment = align
    r = p.add_run()
    r.text = text
    r.font.name = FONT_CN
    r.font.size = Pt(font_size)
    r.font.bold = bold
    r.font.color.rgb = color
    return tb


def add_bullets(slide, left, top, width, height, items, font_size=13.5, color=TEXT, space_after=8):
    tb = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.05)
    tf.margin_right = Inches(0.05)
    for idx, item in enumerate(items):
        p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
        p.space_after = Pt(space_after)
        p.line_spacing = 1.2
        if isinstance(item, tuple):
            lead, rest = item
            r1 = p.add_run()
            r1.text = f"• {lead}："
            r1.font.name = FONT_CN
            r1.font.size = Pt(font_size)
            r1.font.bold = True
            r1.font.color.rgb = BLUE
            r2 = p.add_run()
            r2.text = rest
            r2.font.name = FONT_CN
            r2.font.size = Pt(font_size)
            r2.font.color.rgb = color
        else:
            r = p.add_run()
            r.text = f"• {item}"
            r.font.name = FONT_CN
            r.font.size = Pt(font_size)
            r.font.color.rgb = color
    return tb


def add_header_footer(slide, page_num, title, subtitle, cfg, badge_text=None):
    set_bg(slide, BG)
    # 顶部深色条
    add_rect(slide, 0, 0, 13.333, 0.95, NAVY, rounded=False)
    add_rect(slide, 0, 0.95, 13.333, 0.05, BLUE, rounded=False)
    add_text_box(slide, 0.55, 0.14, 10.5, 0.44, title, font_size=22, bold=True, color=WHITE)
    add_text_box(slide, 0.55, 0.57, 11.0, 0.3, subtitle, font_size=12, color=RGBColor(148, 163, 184))
    # 右上角页码胶囊
    add_rect(slide, 11.8, 0.25, 1.0, 0.42, BLUE, rounded=True)
    add_text_box(
        slide,
        11.8,
        0.28,
        1.0,
        0.36,
        badge_text or f"{page_num} / 12",
        font_size=12,
        bold=True,
        color=WHITE,
        align=PP_ALIGN.CENTER,
    )
    # 底部栏
    add_text_box(
        slide,
        0.55,
        7.12,
        12.2,
        0.28,
        f"{cfg['school']} · {cfg['college']} · {cfg['className']}「{cfg['groupName']}」小组 | {cfg['title']}",
        font_size=10,
        color=MUTED,
    )


def add_notes(slide, text):
    notes_slide = slide.notes_slide
    tf = notes_slide.notes_text_frame
    tf.text = text


def add_framed_screenshot(slide, img_path, left, top, width, caption):
    # 1366x768 比例约为 1.778
    img_h = width / (1366.0 / 768.0)
    add_rect(slide, left - 0.06, top - 0.06, width + 0.12, img_h + 0.42, WHITE, border_color=BORDER, rounded=True)
    if img_path.exists():
        slide.shapes.add_picture(str(img_path), Inches(left), Inches(top), width=Inches(width))
    add_text_box(slide, left, top + img_h + 0.04, width, 0.28, caption, font_size=11, bold=True, color=MUTED, align=PP_ALIGN.CENTER)


def add_table_styled(slide, left, top, width, height, headers, rows, col_widths=None, font_size=11):
    tbl_shape = slide.shapes.add_table(len(rows) + 1, len(headers), Inches(left), Inches(top), Inches(width), Inches(height))
    tbl = tbl_shape.table
    if col_widths:
        for i, w in enumerate(col_widths):
            tbl.columns[i].width = Inches(w)

    all_rows = [headers] + rows
    for r_idx, row_data in enumerate(all_rows):
        for c_idx, val in enumerate(row_data):
            cell = tbl.cell(r_idx, c_idx)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.fill.solid()
            if r_idx == 0:
                cell.fill.fore_color.rgb = NAVY
            elif r_idx % 2 == 1:
                cell.fill.fore_color.rgb = WHITE
            else:
                cell.fill.fore_color.rgb = RGBColor(241, 245, 249)
            p = cell.text_frame.paragraphs[0]
            p.alignment = PP_ALIGN.LEFT
            run = p.add_run()
            run.text = str(val)
            run.font.name = FONT_CN
            run.font.size = Pt(font_size)
            run.font.bold = (r_idx == 0)
            run.font.color.rgb = WHITE if r_idx == 0 else TEXT
    return tbl_shape


def main():
    cfg = json.loads(CFG_PATH.read_text(encoding="utf-8"))
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]

    # =====================================================
    # P1: 封面
    # =====================================================
    s1 = prs.slides.add_slide(blank)
    set_bg(s1, NAVY)
    add_rect(s1, 0, 0, 0.22, 7.5, BLUE, rounded=False)
    add_rect(s1, 0.85, 1.05, 4.1, 0.44, BLUE, rounded=True)
    add_text_box(s1, 0.85, 1.1, 4.1, 0.36, f"{cfg['school']} · {cfg['college']}", font_size=13, bold=True, color=WHITE, align=PP_ALIGN.CENTER)
    if CREST_IMG.exists():
        add_rect(s1, 11.4, 0.65, 1.2, 1.32, WHITE, rounded=True)
        s1.shapes.add_picture(str(CREST_IMG), Inches(11.49), Inches(0.73), height=Inches(1.16))

    add_text_box(s1, 0.85, 1.95, 11.6, 0.7, "《软件工程》课程大作业答辩汇报", font_size=20, bold=True, color=RGBColor(147, 197, 253))
    add_text_box(s1, 0.85, 2.55, 11.8, 1.4, cfg["title"], font_size=36, bold=True, color=WHITE)
    add_text_box(
        s1,
        0.85,
        4.05,
        11.5,
        0.6,
        "统一左闭右开冲突引擎 · 乐观锁与惰性结算双保险 · 7天可用时段智能推荐",
        font_size=16,
        color=RGBColor(203, 213, 225),
    )

    add_rect(s1, 0.85, 5.05, 11.6, 1.65, RGBColor(30, 41, 59), border_color=RGBColor(51, 65, 85), rounded=True)
    members_line = "   |   ".join([f"{m['name']}（{m['role']}）" for m in cfg["members"]])
    add_text_box(s1, 1.15, 5.25, 11.0, 0.4, f"班级与小组：{cfg['className']} · 「{cfg['groupName']}」小组       指导教师：{cfg['teacher']}", font_size=15, bold=True, color=WHITE)
    add_text_box(s1, 1.15, 5.75, 11.0, 0.4, f"小组成员：{members_line}", font_size=14, color=RGBColor(226, 232, 240))
    add_text_box(s1, 1.15, 6.2, 11.0, 0.35, f"汇报时间：{cfg['date']}       技术栈：Node.js 22 (零第三方依赖) + SQLite 3 (WAL) + React 18", font_size=12, color=RGBColor(148, 163, 184))
    add_notes(s1, "【P1 封面｜主讲：樊军政】各位老师、评委同学好，我们是数据科学与工程学院大数据2班「伍贰伍」小组，我是组长樊军政。今天汇报的大作业题目是《面向校园社团的活动场地预约与冲突管理系统》。")

    # =====================================================
    # P2: 背景痛点与系统边界
    # =====================================================
    s2 = prs.slides.add_slide(blank)
    add_header_footer(s2, 2, "一、选题背景、痛点分析与系统边界", "聚焦校园社团单校区免费场地预约场景，明确建设目标与边界约束", cfg)

    add_rect(s2, 0.55, 1.25, 5.95, 5.65, WHITE, border_color=BORDER)
    add_rect(s2, 0.55, 1.25, 5.95, 0.55, RGBColor(254, 242, 242), rounded=False)
    add_text_box(s2, 0.75, 1.33, 5.5, 0.4, "传统人工/群聊预约四大痛点", font_size=16, bold=True, color=RED)
    add_bullets(s2, 0.75, 2.0, 5.55, 4.7, [
        ("时间视图黑盒", "社团在微信群接龙预约，申请人看不到实时空闲，反复询问或撞车提交"),
        ("并发冲突与超卖", "管理员人工对表易出现同一场地同时段重复批复"),
        ("状态流转难追踪", "待审批长期积压、场地临时停用时遗漏通知已预约社团"),
        ("缺乏统计口径", "停用与取消混算，年底难以核算真实场地占用率")
    ], font_size=14, space_after=14)

    add_rect(s2, 6.8, 1.25, 5.98, 5.65, WHITE, border_color=BORDER)
    add_rect(s2, 6.8, 1.25, 5.98, 0.55, BLUE_LIGHT, rounded=False)
    add_text_box(s2, 7.0, 1.33, 5.5, 0.4, "五大建设目标（G01–G05）与系统边界", font_size=16, bold=True, color=BLUE)
    add_bullets(s2, 7.0, 1.95, 5.55, 3.1, [
        ("G01 自主预约", "筛选场地并独立完成提交与结果追踪"),
        ("G02 零双重占用", "同场地有效预约严密防重叠（20并发验证）"),
        ("G03 全程可追溯", "审批/驳回/取消均保留操作人、时间与原因"),
        ("G04 智能推荐(P1)", "冲突时提供未来7天满足硬约束的候选方案"),
        ("G05 精准统计", "按停用差集计算占用率并支持 CSV 导出")
    ], font_size=13, space_after=8)
    add_rect(s2, 7.0, 5.25, 5.55, 1.4, RGBColor(241, 245, 249), border_color=BORDER)
    add_text_box(s2, 7.18, 5.36, 5.2, 1.2, "系统边界约定：仅面向单校区免费场地、单次1–4小时不跨日预约；明确不包含真实支付押金、统一身份认证、硬件门禁、短信与周期性预约；历史记录禁用物理删除。", font_size=12, color=MUTED)
    add_notes(s2, "【P2 痛点与边界｜主讲：樊军政】首先看选题背景：针对群聊登记导致的时间撞车、审批黑盒和统计无口径问题，我们定义了 G01 到 G05 五大目标，并明确单校区免费场地、不跨日预约的系统边界，保证在有限周期内把核心并发与状态机做到极致。")

    # =====================================================
    # P3: 总体架构与数据库设计
    # =====================================================
    s3 = prs.slides.add_slide(blank)
    add_header_footer(s3, 3, "二、总体技术架构与数据库硬约束建模", "零外部运行时依赖设计 · 14张核心表 · 7个数据库底层触发器", cfg)

    # 左：分层架构
    add_rect(s3, 0.55, 1.25, 6.1, 5.65, WHITE, border_color=BORDER)
    add_text_box(s3, 0.75, 1.38, 5.7, 0.4, "B/S 分层架构与技术栈", font_size=16, bold=True, color=NAVY)
    layers = [
        ("表现层 (React 18 + Vite 6)", "8大业务页面，1366×768 零横向滚动，防连点与二次确认弹窗", BLUE_LIGHT, BLUE),
        ("网关与鉴权层 (Node 22 HTTP/HTTPS)", "scrypt密码哈希、30分钟滑动会话、逐请求实时RBAC鉴权", RGBColor(238, 242, 255), RGBColor(67, 56, 202)),
        ("领域服务层 (9个核心 Service)", "预约引擎、推荐算法、场地停用、审批取消、签到、统计、通知", GREEN_LIGHT, GREEN),
        ("持久层 (SQLite 3 WAL + 触发器)", "BEGIN IMMEDIATE 排他写事务 + 防重叠/防篡改底层硬约束", RGBColor(254, 249, 195), AMBER)
    ]
    y = 1.92
    for title_l, desc_l, bg_l, fg_l in layers:
        add_rect(s3, 0.78, y, 5.64, 1.08, bg_l, border_color=BORDER)
        add_text_box(s3, 0.95, y + 0.1, 5.3, 0.35, title_l, font_size=13.5, bold=True, color=fg_l)
        add_text_box(s3, 0.95, y + 0.48, 5.3, 0.5, desc_l, font_size=12, color=TEXT)
        y += 1.22

    # 右：数据库亮点
    add_rect(s3, 6.9, 1.25, 5.88, 5.65, WHITE, border_color=BORDER)
    add_text_box(s3, 7.1, 1.38, 5.5, 0.4, "14 张数据表与 7 个硬约束触发器", font_size=16, bold=True, color=NAVY)
    add_bullets(s3, 7.1, 1.95, 5.5, 4.8, [
        ("防重叠占用触发器", "occupancies 表 BEFORE INSERT/UPDATE 强制校验 startA < endB && startB < endA，冲突直接 ABORT"),
        ("历史与审计不可篡改", "reservation_history 与 audit_logs 挂禁止 UPDATE/DELETE 触发器，只追加留痕"),
        ("防物理删除保护", "venues 存在历史预约/停用引用时禁止 DELETE，保障历史快照永不失真"),
        ("幂等与乐观锁字段", "reservations 含 UNIQUE(applicant_id, idempotency_key) 与 version 版本号"),
        ("生产平滑迁移设计", "文档同步提供 PostgreSQL btree_gist EXCLUDE USING GIST 1:1 参考 DDL")
    ], font_size=13, space_after=11)
    add_notes(s3, "【P3 架构与数据库｜主讲：樊军政（组长）】总体架构上我们采用 Node.js 22 零第三方依赖后端加 React 前端，确保任何电脑都能直接启动；数据库由张林杰负责设计了 14 张表和 7 个底层触发器，做到架构简洁且约束严格。")

    # =====================================================
    # P4: 核心模块 1 - 张林杰（技术负责）
    # =====================================================
    s4 = prs.slides.add_slide(blank)
    add_header_footer(s4, 4, "三、核心模块（一）：三层防重并发引擎、冲突推荐与自动结算", "负责人：张林杰（技术负责） | 文件：db.js, reservationService.js, recommendationService.js, reconcileService.js", cfg)

    boxes = [
        ("第 1 层：请求幂等去重", "前置携带 UUID idempotencyKey\nUNIQUE(applicant_id, idempotency_key)\n弱网连点/重放 20 次仅生成 1 条记录", BLUE_LIGHT, BLUE),
        ("第 2 层：事务排他写锁", "SQLite BEGIN IMMEDIATE 串行化写入\n事务内实时结算到期记录（惰性兜底）\n统一校验 BR01–BR06 与开放规则", GREEN_LIGHT, GREEN),
        ("第 3 层：数据库底层触发器", "插入 occupancies 触发器再次核验重叠\n一旦撞车抛出 OCCUPANCY_OVERLAP 回滚\n批准/取消采用 version 乐观锁防覆盖", RGBColor(254, 242, 242), RED)
    ]
    x = 0.55
    for bt, bd, bgc, fgc in boxes:
        add_rect(s4, x, 1.3, 3.9, 2.35, WHITE, border_color=BORDER)
        add_rect(s4, x, 1.3, 3.9, 0.5, bgc, rounded=False)
        add_text_box(s4, x + 0.15, 1.37, 3.6, 0.36, bt, font_size=14, bold=True, color=fgc)
        add_text_box(s4, x + 0.15, 1.92, 3.6, 1.6, bd, font_size=12.5, color=TEXT)
        x += 4.16

    add_rect(s4, 0.55, 3.9, 12.23, 3.0, WHITE, border_color=BORDER)
    add_text_box(s4, 0.78, 4.05, 11.5, 0.4, "左闭右开区间语义（BR03）与冲突智能推荐算法（FR12）", font_size=16, bold=True, color=NAVY)
    add_bullets(s4, 0.78, 4.55, 11.7, 2.2, [
        ("左闭右开 [start, end)", "10:00–12:00 与 12:00–13:00 满足 10:00 < 13:00 但 12:00 < 12:00 为假，允许无缝衔接（TC02实测通过）"),
        ("推荐排序策略（4级排序）", "当提交 返回 409 冲突时，检索未来 7 天满足容量与设备硬约束的 30 分钟对齐空闲段：按「同场地优先 → 时间偏差绝对值升序 → 开始时间升序 → 场地编号升序」输出前 3 方案"),
        ("推荐不预占安全原则", "推荐方案不锁定任何资源；申请人一键回填提交时，必须重新走完整 FR03 校验（TC10 已验证被抢占后拒绝冲突）")
    ], font_size=13, space_after=9)
    add_notes(s4, "【P4 核心模块一｜主讲：张林杰（约30秒，大白话极简版）】老师好，我是张林杰，我主要负责防重预约、冲突推荐和状态自动结算。核心就三点：第一，为了防止大家同时抢一个场地撞车，我们做了「防重复点击 + 排队写入 + 数据库底层拦截」三道保险；第二，如果刚好撞车了，系统会推荐未来 7 天里最多 3 个空余方案，但不提前占坑，点选后再重新校验；第三，过期没审批或超时没签到的记录会自动失效释放场地，保证不浪费。")

    # =====================================================
    # P5: 核心模块 2 - 赖志鹏
    # =====================================================
    s5 = prs.slides.add_slide(blank)
    add_header_footer(s5, 5, "三、核心模块（二）：前端校园门户与三级钻取交互", "负责人：赖志鹏 | 文件：App.jsx, VenuesPage.jsx, VenueDetailPage.jsx, BookingPage.jsx, ProfilePage.jsx", cfg)

    add_framed_screenshot(s5, SCREEN_DIR / "02-venues-schedule.png", 0.58, 1.3, 5.85, "图1 场地多条件筛选与隐私脱敏按日时间表（1366×768）")
    add_framed_screenshot(s5, SCREEN_DIR / "03-booking-recommendations.png", 6.88, 1.3, 5.85, "图2 冲突检测与 FR12 未来7天推荐方案一键回填")

    add_rect(s5, 0.55, 5.2, 12.23, 1.7, WHITE, border_color=BORDER)
    add_bullets(s5, 0.78, 5.32, 11.7, 1.5, [
        ("1366×768 零横向滚动与隐私脱敏", "Chrome 实测 8 大核心页面 scrollWidth 均等于 1366px；普通申请人看时间表仅见“已占用”，隐藏他人活动名与社团"),
        ("防误操作与高危二次确认", "表单错误高亮定位到字段，提交防连点并自动生成 UUID 幂等键；取消/停用等操作统一接入 ConfirmModal 弹窗确认"),
        ("状态流转可视时间线", "我的预约详情页完整展示从提交、审批、签到至完成/取消的不可篡改时间线与处理原因")
    ], font_size=12.5, space_after=6)
    add_notes(s5, "【P5 核心模块二｜主讲：赖志鹏】大家好，我是赖志鹏，主要负责前端交互与申请人核心页面。大家可以看到左图时间表，他人预约做了隐私脱敏；点击空闲时段直接带入右图表单，若发生冲突会在右侧弹出最多 3 个推荐方案支持一键重填。")

    # =====================================================
    # P6: 核心模块 3 - 江南
    # =====================================================
    s6 = prs.slides.add_slide(blank)
    add_header_footer(s6, 6, "三、核心模块（三）：RBAC 实时鉴权、审批台与场地停用", "负责人：江南 | 文件：authService.js, venueService.js, adminService.js, ApprovalsPage.jsx", cfg)

    add_framed_screenshot(s6, SCREEN_DIR / "05-approvals.png", 0.58, 1.3, 5.85, "图3 场地管理员审批工作台（含禁止自批提示）")
    add_framed_screenshot(s6, SCREEN_DIR / "06-venue-manage.png", 6.88, 1.3, 5.85, "图4 多段开放规则配置与停用影响预览管理")

    add_rect(s6, 0.55, 5.2, 12.23, 1.7, WHITE, border_color=BORDER)
    add_bullets(s6, 0.78, 5.32, 11.7, 1.5, [
        ("安全认证与实时 RBAC 鉴权", "scrypt 自适应哈希 + 5次失败429限流 + 30分钟滑动失效；每次请求实时查库确认角色与所管场地，权限变更立即生效"),
        ("严格职责隔离与乐观锁审批", "系统管理员不自动拥有审批权；双角色管理员严禁自批；审批/驳回携带 version，过期整点即时拦截（TC05）"),
        ("停用原子取消与规则冲突保护", "停用前先预览受影响未来预约，确认后同事务取消并通知，已签到预约拒绝普通停用；修改开放规则冲突时列出冲突清单")
    ], font_size=12.5, space_after=6)
    add_notes(s6, "【P6 核心模块三｜主讲：江南】大家好，我是江南，负责认证权限、审批工作台和场地停用维护。后端严格做到每请求实时鉴权，双角色管理员严禁自批；右图停用场地时必须先预览受影响预约，确认后在同一事务内取消并下发通知，且若存在已签到活动会直接拒绝普通停用。")

    # =====================================================
    # P7: 核心模块 4 - 樊军政（组长）
    # =====================================================
    s7 = prs.slides.add_slide(blank)
    add_header_footer(s7, 7, "三、核心模块（四）：核验签到、站内通知与统计口径", "负责人：樊军政（组长） | 文件：app.js, checkinService.js, statsService.js, notificationService.js", cfg)

    add_framed_screenshot(s7, SCREEN_DIR / "07-checkin-stats.png", 0.58, 1.3, 5.85, "图5 核验签到与标准口径使用率统计及 CSV 导出")
    add_framed_screenshot(s7, SCREEN_DIR / "08-admin-audit.png", 6.88, 1.3, 5.85, "图6 系统管理后台与不可篡改审计日志检索")

    add_rect(s7, 0.55, 5.2, 12.23, 1.7, WHITE, border_color=BORDER)
    add_bullets(s7, 0.78, 5.32, 11.7, 1.5, [
        ("精确边界签到与异常终止", "签到窗口两端均包含 [开始-15m, 开始+15m]，重复签到幂等返回；超时 1 秒自动记 NO_SHOW 不可补签；支持现场异常终止"),
        ("定时 + 惰性双保险结算与通知重试", "后台 30s 调度 + 读写入口实时结算到期状态；通知同事务落库，发送失败记录 task_logs 且绝不回滚业务，支持去重重试"),
        ("停用区间差集算占用率", "分子取区间裁剪的已批/已签/已完成分钟之和；分母取开放段减去 ACTIVE 停用差集，分母为 0 显示“不适用”")
    ], font_size=12.5, space_after=6)
    add_notes(s7, "【P7 核心模块四｜主讲：樊军政（组长）】这一部分由我负责核验签到、站内通知与使用率统计口径。统计分母采用开放规则与停用区间的精确差集，防止重复扣减；同时通知失败绝不回滚审批结果，并在管理后台留痕可重试。")

    # =====================================================
    # P8: 现场作品演示动线
    # =====================================================
    s8 = prs.slides.add_slide(blank)
    add_header_footer(s8, 8, "四、现场作品演示动线与演示账号", "3 分钟闭环验证全流程高光能力 · 演示环境一键即开", cfg)

    steps = [
        ("Step 1", "隐私脱敏与冲突推荐", "以 student1 登录查看 V101 时间表（他人仅见“已占用”）→ 提交重叠时段触发 409 与 3 个推荐方案 → 一键回填提交成功"),
        ("Step 2", "禁止自批与审批流转", "以 dual_admin 登录审批台展示本人申请显示“本人申请不可自批” → 切换 admin_a 批准或驳回，观察站内通知"),
        ("Step 3", "停用预览与统计导出", "在场地维护发起停用预览受影响预约清单；进入签到与统计页查看占用率及导出 UTF-8 CSV 报表"),
        ("Step 4", "审计安全与测试验证", "以 sysadmin 查看不可篡改审计日志；终端运行 npm test 现场 2 秒跑通 TC01–TC12 全部绿勾")
    ]
    y = 1.3
    for idx_s, title_s, desc_s in steps:
        add_rect(s8, 0.55, y, 7.65, 1.25, WHITE, border_color=BORDER)
        add_rect(s8, 0.72, y + 0.28, 1.15, 0.68, BLUE, rounded=True)
        add_text_box(s8, 0.72, y + 0.42, 1.15, 0.4, idx_s, font_size=14, bold=True, color=WHITE, align=PP_ALIGN.CENTER)
        add_text_box(s8, 2.05, y + 0.14, 5.9, 0.35, title_s, font_size=14.5, bold=True, color=NAVY)
        add_text_box(s8, 2.05, y + 0.5, 5.9, 0.65, desc_s, font_size=12, color=MUTED)
        y += 1.42

    add_rect(s8, 8.45, 1.3, 4.33, 4.3, WHITE, border_color=BORDER)
    add_rect(s8, 8.45, 1.3, 4.33, 0.52, NAVY, rounded=False)
    add_text_box(s8, 8.65, 1.38, 3.9, 0.36, "演示账号速查（密码 Demo@123456）", font_size=14, bold=True, color=WHITE)
    add_table_styled(
        s8,
        8.6,
        1.95,
        4.03,
        3.5,
        ["账号", "角色 / 权限范围"],
        [
            ["student1", "申请人（赖同学）"],
            ["student2 / 3", "申请人（越权/上限测试）"],
            ["admin_a", "场地管理员（V101-202,401）"],
            ["admin_b", "场地管理员（V301-402）"],
            ["dual_admin", "双角色（自批拦截演示）"],
            ["sysadmin", "系统管理员（无审批权）"]
        ],
        col_widths=[1.35, 2.68],
        font_size=11
    )
    add_rect(s8, 8.45, 5.75, 4.33, 1.15, BLUE_LIGHT, border_color=BLUE)
    add_text_box(s8, 8.62, 5.84, 4.0, 0.3, "公网在线访问链接（所有人可打开）", font_size=12, bold=True, color=BLUE)
    add_text_box(s8, 8.62, 6.16, 4.0, 0.65, f"{cfg.get('liveUrl', '')}\n仓库：{cfg.get('repoUrl', '')}", font_size=10.5, color=TEXT)
    add_notes(s8, "【P8 演示动线】接下来进入现场系统演示环节，我们将按右表演示账号依次展示：冲突与推荐重选、禁止自批与审批、停用预览与统计导出，以及现场命令行跑通全部 13 项自动化验收测试。")

    # =====================================================
    # P9: 自动化验收测试结果
    # =====================================================
    s9 = prs.slides.add_slide(blank)
    add_header_footer(s9, 9, "五、自动化验收测试结果（TC01–TC12）", "基于 node --test 全自动端到端验证 · 真实运行 0 失败", cfg)

    add_rect(s9, 0.55, 1.22, 12.23, 0.72, GREEN_LIGHT, border_color=GREEN)
    add_text_box(s9, 0.75, 1.35, 11.8, 0.45, "实测结论：npm test 共执行 14 项自动化测试套件，14 / 14 全部通过（0 Failed, 0 Skipped），总耗时 2.14 秒", font_size=16, bold=True, color=GREEN, align=PP_ALIGN.CENTER)

    add_table_styled(
        s9,
        0.55,
        2.1,
        12.23,
        4.85,
        ["编号", "测试核心场景与边界条件", "实测耗时", "结果"],
        [
            ["TC01–TC02", "合规申请生成 RSV-* 编号；10:00–12:00 已占时 11:30–12:30 拒(409)，12:00–13:00 首尾相接过", "161.8 ms", "PASS"],
            ["TC03", "20 不同账号真并发抢占同一时段恰好 1 成功 19 冲突；同一幂等键并发 20 次仅 1 条记录", "527.2 ms", "PASS"],
            ["TC04", "越权读他人(403)、跨场地审批(403)、管理员自批(403)、系统管理员审批(403)；撤销权限立即生效", "149.8 ms", "PASS"],
            ["TC05–TC06", "审批到期整点即失效(409)；批准与取消并发仅首转换成功；开场前恰 2h 本人可取消，晚 1s 拒绝", "260.7 ms", "PASS"],
            ["TC07", "停用预览列出未来受影响记录并批量取消通知，与并发申请零重叠；已签到预约阻断普通停用", "135.5 ms", "PASS"],
            ["TC08–TC09", "签到窗口[-15m, +15m]两端包含且重复幂等，超时 1s 记未到场；通知失败不回退业务且重试去重", "195.9 ms", "PASS"],
            ["TC10–TC11", "推荐方案被抢占后重选必须重走 FR03 校验；在线热备份 -> 物理删库 -> 恢复 integrity_check=ok", "135.0 ms", "PASS"],
            ["TC12+回归", "8h开放扣2h停用算得50%、0分母显示不适用；多场地统计隔离、规则重叠拦截、末位管理员保护、24:00边界", "528.2 ms", "PASS"]
        ],
        col_widths=[1.45, 8.65, 1.15, 0.98],
        font_size=11.5
    )
    add_notes(s9, "【P9 验收测试｜主讲：张林杰（约20秒，极简版）】这部分是自动化验收结果。我们把需求里的全部场景写成了 14 项自动化测试，运行 npm test 两秒就能跑完，14 项全部通过、0 失败，重点验证了 20 个人同时抢一个时段只会成功 1 个、以及各种越权和边界时间都不会出错。")

    # =====================================================
    # P10: 压测与容灾实测
    # =====================================================
    s10 = prs.slides.add_slide(blank)
    add_header_footer(s10, 10, "六、NFR01 大规模压测与 NFR05 容灾恢复实测", "50 场地 / 500 账号 / 10,000 预约基线 · 真实压测脚本跑出实测数据", cfg)

    kpis = [
        ("2,741.62", "req/s 吞吐量 (QPS)", "30秒处理 82,265 次请求", BLUE),
        ("21.31 ms", "P95 响应耗时", "远优于 <= 2000 ms 验收线", GREEN),
        ("0% / 0条", "非预期错误 / 重叠占用", "5xx 为 0，底层零并发冲突漏过", BLUE),
        ("31 ms", "NFR05 删库恢复耗时", "VACUUM INTO + SHA256 校验", GREEN)
    ]
    kx = 0.55
    for val, lbl, sub, col in kpis:
        add_rect(s10, kx, 1.3, 2.9, 1.85, WHITE, border_color=BORDER)
        add_rect(s10, kx, 1.3, 2.9, 0.1, col, rounded=False)
        add_text_box(s10, kx + 0.15, 1.52, 2.6, 0.65, val, font_size=28, bold=True, color=col, align=PP_ALIGN.CENTER)
        add_text_box(s10, kx + 0.15, 2.18, 2.6, 0.35, lbl, font_size=13, bold=True, color=NAVY, align=PP_ALIGN.CENTER)
        add_text_box(s10, kx + 0.15, 2.55, 2.6, 0.45, sub, font_size=11, color=MUTED, align=PP_ALIGN.CENTER)
        kx += 3.11

    add_table_styled(
        s10,
        0.55,
        3.4,
        12.23,
        3.5,
        ["非功能需求项", "实测方案与数据规模", "实测关键指标", "达标情况"],
        [
            ["NFR01 性能指标", "50 场地 / 500 账号 / 10,000 预约；50 并发（读 80.2% / 写 19.8%）", "P50=17.89ms, P95=21.31ms, P99=25.99ms, 错误率 0%", "达标（支持 load-test:full 10分钟）"],
            ["NFR02 并发一致性", "20 并发同槽位抢占 + 82,265 次混合压测后全表扫描", "同场地重叠占用 COUNT = 0，20次幂等键重放仅1条记录", "达标"],
            ["NFR05 灾难恢复", "VACUUM INTO 热备份 -> 物理删除主库及 WAL/SHM -> 恢复校验", "31 ms 完成恢复，PRAGMA integrity_check = ok，外键全一致", "达标（远小于 30 分钟 SLA）"],
            ["NFR06/07 浏览器", "稳定版 Chrome (1366×768) 逐页遍历 8 大核心界面", "8/8 页面 scrollWidth === 1366px（0 横向滚动条）", "达标"]
        ],
        col_widths=[2.1, 4.3, 4.0, 1.83],
        font_size=11.5
    )
    add_notes(s10, "【P10 性能与备恢实测｜主讲：张林杰（约20秒，极简版）】最后看性能压测和容灾演练：我们在 50 个场地、500 个账号、1 万条预约的数据量下，用 50 并发压测了 30 秒，一共处理 8 万多次请求，每秒吞吐 2741 次、95% 请求在 21 毫秒内返回，0 错误、0 撞车；删库恢复演练也只用 31 毫秒就完整恢复并通过校验。")

    # =====================================================
    # P11: 小组分工与工作量明细
    # =====================================================
    s11 = prs.slides.add_slide(blank)
    add_header_footer(s11, 11, "七、小组分工协作与工作量明细", "4 人均衡协同 · 模块边界清晰 · 交叉复核代码与口径", cfg)

    add_table_styled(
        s11,
        0.55,
        1.32,
        12.23,
        5.55,
        ["成员（定位）", "负责核心模块与主要工作内容", "主要交付源码 / 脚本 / 文档文件", "核心定位与复核"],
        [
            [
                f"{cfg['members'][0]['name']}\n({cfg['members'][0]['role']}\n{cfg['members'][0]['studentId']})",
                cfg["members"][0]["modules"],
                cfg["members"][0]["files"],
                "组长统筹\n(复核全流程业务闭环)"
            ],
            [
                f"{cfg['members'][3]['name']}\n({cfg['members'][3]['role']}\n{cfg['members'][3]['studentId']})",
                cfg["members"][3]["modules"],
                cfg["members"][3]["files"],
                "技术负责\n(核心引擎/测试/部署把关)"
            ],
            [
                f"{cfg['members'][1]['name']}\n({cfg['members'][1]['role']}\n{cfg['members'][1]['studentId']})",
                cfg["members"][1]["modules"],
                cfg["members"][1]["files"],
                "前端主力\n(复核接口联调与兼容)"
            ],
            [
                f"{cfg['members'][2]['name']}\n({cfg['members'][2]['role']}\n{cfg['members'][2]['studentId']})",
                cfg["members"][2]["modules"],
                cfg["members"][2]["files"],
                "后端安全主力\n(复核权限隔离与停用)"
            ]
        ],
        col_widths=[1.95, 4.15, 4.05, 2.08],
        font_size=10.5
    )
    add_notes(s11, "【P11 分工与工作量】这是我们小组四名成员的实际模块分工与交付源码清单，四人工作量均衡：组长樊军政统筹进度及网关签到统计，技术负责张林杰攻关数据库触发器、并发引擎、测试压测与部署，赖志鹏、江南分别主攻前端校园门户与安全鉴权运维，相互交叉复核。")

    # =====================================================
    # P12: 致谢与 Q&A
    # =====================================================
    s12 = prs.slides.add_slide(blank)
    set_bg(s12, NAVY)
    add_rect(s12, 0, 0, 0.22, 7.5, GREEN, rounded=False)
    add_text_box(s12, 1.0, 2.1, 11.3, 1.1, "感谢聆听 · 请各位老师与评委同学批评指正", font_size=34, bold=True, color=WHITE, align=PP_ALIGN.CENTER)
    add_text_box(s12, 1.0, 3.35, 11.3, 0.6, "Q & A  答辩提问与技术交流", font_size=22, bold=True, color=RGBColor(147, 197, 253), align=PP_ALIGN.CENTER)

    add_rect(s12, 1.6, 4.35, 10.1, 1.85, RGBColor(30, 41, 59), border_color=RGBColor(51, 65, 85), rounded=True)
    add_text_box(
        s12,
        1.8,
        4.55,
        9.7,
        1.45,
        f"{cfg['school']} · {cfg['college']} · {cfg['className']}「{cfg['groupName']}」小组\n成员：{'、'.join(m['name'] for m in cfg['members'])}     指导教师：{cfg['teacher']}\n公网体验：{cfg.get('liveUrl', '')}",
        font_size=15,
        color=RGBColor(226, 232, 240),
        align=PP_ALIGN.CENTER,
    )
    add_notes(
        s12,
        "【P12 高频提问极简备答要点（大白话一句话版）】\n"
        "1. 多人同时抢同一时段怎么防重？答：我们有三层保护——前端防连点、后端排队写入、数据库触发器兜底，所以 20 人并发也只会成功 1 个，绝对不会撞车。\n"
        "2. 过期没审批怎么办？答：系统除了每 30 秒自动清理外，每次打开页面或审批前也会先检查一遍是否到期，所以到期一秒都不会被误批。\n"
        "3. 停用恢复后原预约为什么不自动恢复？答：因为原社团可能已经改约别的场地了，自动恢复反而容易二次撞车，需要的话直接重新预约就行。\n"
        "4. 系统管理员能审批吗？答：不能，职责分开，系统管理员只管账号和日志，审批只有对应场地的管理员才能点，而且不能批自己的申请。"
    )

    # =====================================================
    # 附录 A1: Q&A 备用页 — SQLite 7 个底层硬约束触发器核心 SQL
    # =====================================================
    a1 = prs.slides.add_slide(blank)
    add_header_footer(a1, 13, "附录 A1（答辩备用）：SQLite 7 个底层硬约束触发器", "应用层 BEGIN IMMEDIATE + 数据库触发器双保险，从存储引擎层面杜绝脏数据", cfg, badge_text="附录 A1")

    add_rect(a1, 0.55, 1.25, 6.0, 5.65, WHITE, border_color=BORDER)
    add_rect(a1, 0.55, 1.25, 6.0, 0.5, RGBColor(254, 242, 242), rounded=False)
    add_text_box(a1, 0.75, 1.32, 5.6, 0.36, "1. occupancies 防重叠触发器（INSERT / UPDATE 共 2 个）", font_size=13.5, bold=True, color=RED)
    sql_overlap = (
        "CREATE TRIGGER trg_occupancies_no_overlap_insert\n"
        "BEFORE INSERT ON occupancies\n"
        "BEGIN\n"
        "  SELECT CASE WHEN EXISTS (\n"
        "    SELECT 1 FROM occupancies\n"
        "    WHERE venue_id = NEW.venue_id\n"
        "      AND start_ts < NEW.end_ts\n"
        "      AND NEW.start_ts < end_ts\n"
        "  ) THEN RAISE(ABORT, 'OCCUPANCY_OVERLAP')\n"
        "  END;\n"
        "END;"
    )
    add_rect(a1, 0.75, 1.9, 5.6, 3.05, RGBColor(248, 250, 252), border_color=BORDER)
    add_text_box(a1, 0.9, 2.02, 5.3, 2.8, sql_overlap, font_size=11.5, color=NAVY)
    add_text_box(
        a1,
        0.75,
        5.12,
        5.6,
        1.6,
        "• 左闭右开语义 [start_ts, end_ts)：10:00–12:00 与 12:00–13:00 满足 12:00 < 12:00 为假，允许首尾无缝衔接。\n"
        "• reservation 与 closure 统一落表 occupancies，从数据库底层统一封堵并发撞车。",
        font_size=12,
        color=MUTED,
    )

    add_rect(a1, 6.8, 1.25, 5.98, 5.65, WHITE, border_color=BORDER)
    add_rect(a1, 6.8, 1.25, 5.98, 0.5, BLUE_LIGHT, rounded=False)
    add_text_box(a1, 7.0, 1.32, 5.55, 0.36, "2. 审计/历史防篡改 & 场地防误删触发器（共 5 个）", font_size=13.5, bold=True, color=BLUE)
    add_bullets(a1, 7.0, 1.92, 5.55, 4.8, [
        ("trg_history_no_update / no_delete（2 个）", "挂接于 reservation_history 表，BEFORE UPDATE/DELETE 直接 RAISE(ABORT, 'RESERVATION_HISTORY_IMMUTABLE')，确保预约流转轨迹只追加不可改写"),
        ("trg_audit_no_update / no_delete（2 个）", "挂接于 audit_logs 表，BEFORE UPDATE/DELETE 直接 RAISE(ABORT, 'AUDIT_LOG_IMMUTABLE')，满足安全审计不可抵赖要求"),
        ("trg_venues_no_delete_referenced（1 个）", "挂接于 venues 表，若 reservations 或 closures 存在关联引用则阻止 DELETE 并抛出 VENUE_HAS_HISTORY_RECORDS，历史快照永不悬空"),
        ("PostgreSQL 1:1 迁移演进", "生产迁移时可直接利用 btree_gist 扩展创建 EXCLUDE USING GIST (venue_id WITH =, int8range(start_ts, end_ts, '[)') WITH &&)")
    ], font_size=12.5, space_after=12)
    add_notes(a1, "【附录 A1】若评委追问 SQLite 如何从底层防重与防篡改，可直接展示这 7 个触发器定义。")

    # =====================================================
    # 附录 A2: Q&A 备用页 — REST API 接口总览与状态码规范
    # =====================================================
    a2 = prs.slides.add_slide(blank)
    add_header_footer(a2, 14, "附录 A2（答辩备用）：REST API 接口总览与状态码规范", "统一 Cookie/Bearer 会话鉴权 · 携带 X-Request-Id 全链路追踪 · 脱敏错误返回", cfg, badge_text="附录 A2")

    add_table_styled(
        a2,
        0.55,
        1.22,
        12.23,
        4.45,
        ["业务域", "核心 REST 接口清单", "权限要求", "关键约束与特性"],
        [
            ["认证会话", "POST /api/auth/login, POST /api/auth/logout, GET /api/auth/me", "公开 / 已登录", "scrypt 哈希、5次429限流、30分钟滑动过期"],
            ["场地与日程", "GET /api/venues, GET /api/venues/:id, GET /api/venues/:id/schedule", "已登录用户", "普通申请人看时间表做隐私脱敏，管理员看详情"],
            ["预约与推荐", "POST /api/reservations, GET /api/reservations/my, POST /api/recommendations", "申请人/管理员", "UUID 幂等去重、409 冲突返回最多 3 个推荐"],
            ["审批与取消", "GET /api/reservations/approvals, POST /approve, /reject, /cancel", "所管场地管理员", "version 乐观锁、禁止自批、开场前 2h 自助取消"],
            ["场地维护", "POST /api/venues, PATCH /:id, PUT /open-rules, POST /closures(/preview|/release)", "所管场地/系统管理员", "规则冲突拦截清单、停用影响预览与原子取消"],
            ["签到与统计", "GET /api/checkins/lookup, POST /api/checkins, GET /api/stats(/export)", "所管场地管理员", "[-15m, +15m] 双闭窗口、停用差集占用率与 CSV"],
            ["通知与管理", "GET/POST /api/notifications*, GET/POST/PATCH /api/admin/users, settings, audit-logs", "本人 / 系统管理员", "站内通知已读不影响业务、末位 SYS_ADMIN 防误锁"]
        ],
        col_widths=[1.45, 5.15, 1.85, 3.78],
        font_size=10.5
    )

    add_rect(a2, 0.55, 5.82, 12.23, 1.12, WHITE, border_color=BORDER)
    add_text_box(
        a2,
        0.75,
        5.92,
        11.8,
        0.92,
        "统一 HTTP 状态码规范：200/201 成功（幂等命中返回 200）  |  400 参数或业务规则校验失败（返回具体 field）  |  401 未登录或会话超时\n"
        "403 越权、跨场地审批或自批拦截  |  404 资源不存在  |  409 区间冲突（附 FR12 推荐方案）或乐观锁版本冲突  |  429 登录失败限流",
        font_size=12,
        color=TEXT,
    )
    add_notes(a2, "【附录 A2】展示全系统 28 个 RESTful API 的分层、实时权限隔离及标准化错误码约定。")

    # =====================================================
    # 附录 A3: Q&A 备用页 — 8 状态机流转矩阵与双保险结算
    # =====================================================
    a3 = prs.slides.add_slide(blank)
    add_header_footer(a3, 15, "附录 A3（答辩备用）：预约 8 状态机完整流转与双保险结算", "占用资源态（PENDING / APPROVED / CHECKED_IN）与 5 类终态严格隔离", cfg, badge_text="附录 A3")

    add_table_styled(
        a3,
        0.55,
        1.22,
        12.23,
        4.3,
        ["当前状态", "触发条件 / 操作人", "目标状态", "occupancies 占用表动作", "关键约束条件"],
        [
            ["新建", "申请人提交预约", "PENDING（待审批）", "写入 RESERVATION 占用", "提前 24h–14d、1–4h 不跨日、<=3条"],
            ["PENDING", "所管场地管理员批准", "APPROVED（已批准）", "保持占用", "非本人申请、version 匹配、未过期"],
            ["PENDING", "管理员驳回 / 申请人取消 / 停用", "REJECTED / CANCELLED", "立即删除释放时段", "驳回与停用强制填写 1–200 字原因"],
            ["PENDING", "超过 min(24h, 开始前2h)", "EXPIRED（已失效）", "立即删除释放时段", "定时 30s + 事务内惰性结算双兜底"],
            ["APPROVED", "开场前 >=2h 取消 / 管理员取消", "CANCELLED（已取消）", "立即删除释放时段", "不足 2h 仅管理员填原因可取消"],
            ["APPROVED", "[-15m, +15m] 管理员核验签到", "CHECKED_IN（已签到）", "保持占用", "窗口两端包含，重复签到幂等返回"],
            ["APPROVED", "超过开始后 15m 未签到", "NO_SHOW（未到场）", "立即删除释放时段", "自动结算且禁止补签"],
            ["CHECKED_IN", "正常结束 / 现场异常终止", "COMPLETED / CANCELLED", "结束或终止后释放", "异常终止须管理员填原因并记审计"]
        ],
        col_widths=[1.4, 2.75, 2.35, 2.35, 3.38],
        font_size=10.5
    )

    add_rect(a3, 0.55, 5.68, 12.23, 1.25, GREEN_LIGHT, border_color=GREEN)
    add_text_box(
        a3,
        0.75,
        5.8,
        11.8,
        1.0,
        "定时 + 惰性双保险结算机制：\n"
        "• 后台 scheduler 每 30 秒扫描一次到期 PENDING / APPROVED / CHECKED_IN 记录并自动结算；\n"
        "• 所有写入事务及空闲查询入口均先执行 reconcileExpiredStatuses(..., { inTransaction: true })，确保即使在到期后第 1 秒访问，也不会读取或审批已失效记录。",
        font_size=12,
        color=TEXT,
    )
    add_notes(a3, "【附录 A3】完整说明 8 个业务状态之间的合法转移路径、占用表释放时机以及 30 秒定时+惰性结算的双重可靠性。")

    prs.save(str(OUT_PPTX))
    print(f"Generated PPTX: {OUT_PPTX}")


if __name__ == "__main__":
    main()
