#!/usr/bin/env python3
"""
【模块职责】生成答辩演示 PPTX（12 页正片 + 3 页技术附录，SCNU 海蓝学术风、实机真机框、并发流程图与性能对比图）
【负责成员】张林杰
"""
import json
from pathlib import Path
from PIL import Image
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
BANNER_IMG = ASSETS_DIR / "scnu-banner.png"

FONT_CN = "PingFang SC"

# SCNU 校园海蓝学术配色体系
NAVY = RGBColor(22, 58, 112)        # #163A70
BLUE = RGBColor(27, 79, 156)        # #1B4F9C
PRIMARY = RGBColor(33, 91, 181)     # #215BB5
BLUE_LIGHT = RGBColor(238, 244, 252)  # #EEF4FC
SKY_BORDER = RGBColor(191, 212, 242)

GREEN = RGBColor(15, 123, 83)       # #0F7B53
GREEN_LIGHT = RGBColor(239, 250, 245)  # #EFFAF5
GREEN_BORDER = RGBColor(167, 243, 208)

AMBER = RGBColor(180, 83, 9)        # #B45309
AMBER_LIGHT = RGBColor(255, 251, 235)

RED = RGBColor(201, 48, 44)         # #C9302C
RED_LIGHT = RGBColor(253, 242, 242)

BG = RGBColor(244, 247, 251)        # #F4F7FB
WHITE = RGBColor(255, 255, 255)
SLATE_LIGHT = RGBColor(241, 245, 249)
DARK_CODE = RGBColor(15, 23, 42)
TEXT = RGBColor(30, 41, 59)
MUTED = RGBColor(100, 116, 139)
BORDER = RGBColor(214, 224, 236)


def set_bg(slide, color):
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = color


def add_rect(slide, left, top, width, height, fill_color, border_color=None, rounded=True, radius_adj=0.04):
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
        shp.adjustments[0] = radius_adj
    return shp


def add_text_box(
    slide,
    left,
    top,
    width,
    height,
    text,
    font_size=14,
    bold=False,
    color=TEXT,
    align=PP_ALIGN.LEFT,
    valign=MSO_ANCHOR.TOP,
    line_spacing=1.18,
):
    tb = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = valign
    tf.margin_left = Inches(0.04)
    tf.margin_right = Inches(0.04)
    tf.margin_top = Inches(0.03)
    tf.margin_bottom = Inches(0.03)
    lines = str(text).split("\n")
    for idx, line in enumerate(lines):
        p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
        p.alignment = align
        p.line_spacing = line_spacing
        r = p.add_run()
        r.text = line
        r.font.name = FONT_CN
        r.font.size = Pt(font_size)
        r.font.bold = bold
        r.font.color.rgb = color
    return tb


def add_bullets(slide, left, top, width, height, items, font_size=13, color=TEXT, space_after=7, lead_color=BLUE):
    tb = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.04)
    tf.margin_right = Inches(0.04)
    tf.margin_top = Inches(0.02)
    tf.margin_bottom = Inches(0.02)
    for idx, item in enumerate(items):
        p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
        p.space_after = Pt(space_after)
        p.line_spacing = 1.18
        if isinstance(item, tuple):
            lead, rest = item
            r1 = p.add_run()
            r1.text = f"▪ {lead}："
            r1.font.name = FONT_CN
            r1.font.size = Pt(font_size)
            r1.font.bold = True
            r1.font.color.rgb = lead_color
            r2 = p.add_run()
            r2.text = rest
            r2.font.name = FONT_CN
            r2.font.size = Pt(font_size)
            r2.font.color.rgb = color
        else:
            r = p.add_run()
            r.text = f"▪ {item}"
            r.font.name = FONT_CN
            r.font.size = Pt(font_size)
            r.font.color.rgb = color
    return tb


def add_header_footer(slide, page_num, title, subtitle, cfg, badge_text=None):
    set_bg(slide, BG)
    # 顶部海蓝导航条 + 金色/亮蓝细分割线
    add_rect(slide, 0, 0, 13.333, 0.96, NAVY, rounded=False)
    add_rect(slide, 0, 0.96, 13.333, 0.045, PRIMARY, rounded=False)

    # 左上小徽标白底
    if CREST_IMG.exists():
        add_rect(slide, 0.45, 0.17, 0.56, 0.62, WHITE, rounded=True, radius_adj=0.12)
        slide.shapes.add_picture(str(CREST_IMG), Inches(0.50), Inches(0.21), height=Inches(0.54))
        text_x = 1.14
    else:
        text_x = 0.55

    add_text_box(slide, text_x, 0.13, 10.3, 0.44, title, font_size=21, bold=True, color=WHITE)
    add_text_box(slide, text_x, 0.57, 10.5, 0.3, subtitle, font_size=11.5, color=RGBColor(191, 219, 254))

    # 右上页码胶囊
    add_rect(slide, 11.82, 0.27, 1.05, 0.42, PRIMARY, border_color=RGBColor(147, 197, 253), rounded=True, radius_adj=0.18)
    add_text_box(
        slide,
        11.82,
        0.30,
        1.05,
        0.36,
        badge_text or f"{page_num} / 12",
        font_size=12,
        bold=True,
        color=WHITE,
        align=PP_ALIGN.CENTER,
    )

    # 底部细线与页脚信息
    add_rect(slide, 0.55, 7.08, 12.23, 0.015, BORDER, rounded=False)
    add_text_box(
        slide,
        0.55,
        7.12,
        9.4,
        0.28,
        f"{cfg['school']} · {cfg['college']} · {cfg['className']}「{cfg['groupName']}」小组 | {cfg['title']}",
        font_size=10,
        color=MUTED,
    )
    add_text_box(
        slide,
        9.95,
        7.12,
        2.83,
        0.28,
        cfg.get("liveUrl", ""),
        font_size=10,
        color=BLUE,
        align=PP_ALIGN.RIGHT,
    )


def add_notes(slide, text):
    notes_slide = slide.notes_slide
    tf = notes_slide.notes_text_frame
    tf.text = text


def fit_picture_in_box(slide, img_path, box_left, box_top, box_w, box_h):
    if not img_path.exists():
        return
    with Image.open(img_path) as im:
        pw, ph = im.size
    ratio = pw / ph
    box_ratio = box_w / box_h
    if ratio >= box_ratio:
        draw_w = box_w
        draw_h = box_w / ratio
        x = box_left
        y = box_top + (box_h - draw_h) / 2.0
    else:
        draw_h = box_h
        draw_w = box_h * ratio
        x = box_left + (box_w - draw_w) / 2.0
        y = box_top
    slide.shapes.add_picture(str(img_path), Inches(x), Inches(y), width=Inches(draw_w), height=Inches(draw_h))


def add_framed_screenshot(slide, img_path, left, top, width, height, caption, badge=None):
    add_rect(slide, left, top, width, height, WHITE, border_color=BORDER, rounded=True, radius_adj=0.03)
    # 浏览器小标题条
    add_rect(slide, left, top, width, 0.24, SLATE_LIGHT, border_color=BORDER, rounded=False)
    add_text_box(slide, left + 0.1, top + 0.02, width - 0.2, 0.2, badge or caption, font_size=9.5, bold=True, color=NAVY)
    fit_picture_in_box(slide, img_path, left + 0.08, top + 0.28, width - 0.16, height - 0.62)
    add_text_box(slide, left + 0.06, top + height - 0.30, width - 0.12, 0.26, caption, font_size=10.5, bold=True, color=MUTED, align=PP_ALIGN.CENTER)


def add_table_styled(
    slide,
    left,
    top,
    width,
    height,
    headers,
    rows,
    col_widths=None,
    font_size=11,
    pass_col=None,
):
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
            cell.margin_left = Inches(0.08)
            cell.margin_right = Inches(0.08)
            cell.margin_top = Inches(0.04)
            cell.margin_bottom = Inches(0.04)
            cell.fill.solid()
            is_pass = pass_col is not None and r_idx > 0 and c_idx == pass_col and str(val).strip() == "PASS"
            if r_idx == 0:
                cell.fill.fore_color.rgb = NAVY
            elif is_pass:
                cell.fill.fore_color.rgb = GREEN_LIGHT
            elif r_idx % 2 == 1:
                cell.fill.fore_color.rgb = WHITE
            else:
                cell.fill.fore_color.rgb = SLATE_LIGHT

            p = cell.text_frame.paragraphs[0]
            p.alignment = PP_ALIGN.CENTER if is_pass else PP_ALIGN.LEFT
            p.line_spacing = 1.12
            run = p.add_run()
            run.text = str(val)
            run.font.name = FONT_CN
            run.font.size = Pt(font_size)
            run.font.bold = (r_idx == 0) or is_pass
            run.font.color.rgb = WHITE if r_idx == 0 else (GREEN if is_pass else TEXT)
    return tbl_shape


def main():
    cfg = json.loads(CFG_PATH.read_text(encoding="utf-8"))
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]

    # =====================================================
    # P1: 封面（深海蓝左栏 + 右侧双端真机演示预览）
    # =====================================================
    s1 = prs.slides.add_slide(blank)
    set_bg(s1, NAVY)
    add_rect(s1, 0, 0, 0.18, 7.5, PRIMARY, rounded=False)
    # 右侧浅冰蓝展示衬底
    add_rect(s1, 8.28, 0, 5.053, 7.5, BLUE_LIGHT, rounded=False)
    add_rect(s1, 8.28, 0, 0.05, 7.5, SKY_BORDER, rounded=False)

    # 左上校徽 + 学院徽标
    if CREST_IMG.exists():
        add_rect(s1, 0.65, 0.62, 0.92, 1.02, WHITE, rounded=True, radius_adj=0.1)
        s1.shapes.add_picture(str(CREST_IMG), Inches(0.73), Inches(0.69), height=Inches(0.88))
    add_rect(s1, 1.75, 0.72, 4.35, 0.42, PRIMARY, border_color=SKY_BORDER, rounded=True, radius_adj=0.15)
    add_text_box(s1, 1.75, 0.76, 4.35, 0.34, f"{cfg['school']} · {cfg['college']}", font_size=13, bold=True, color=WHITE, align=PP_ALIGN.CENTER)
    add_text_box(s1, 1.75, 1.22, 5.8, 0.38, "《软件工程》课程大作业答辩汇报", font_size=17, bold=True, color=RGBColor(147, 197, 253))

    # 主标题与副标题
    add_text_box(s1, 0.65, 2.0, 7.3, 1.65, cfg["title"], font_size=33, bold=True, color=WHITE, line_spacing=1.18)
    add_text_box(
        s1,
        0.65,
        3.78,
        7.25,
        0.75,
        "左闭右开冲突引擎 · 幂等/锁/触发器三层防重 · 7 天智能推荐 · 双端零溢出自适应",
        font_size=14.5,
        color=RGBColor(203, 213, 225),
    )

    # 底部团队信息卡片
    add_rect(s1, 0.65, 4.82, 7.3, 2.05, RGBColor(16, 42, 84), border_color=RGBColor(59, 102, 168), rounded=True)
    members_line = "   |   ".join([f"{m['name']}（{m['role']}）" for m in cfg["members"]])
    add_text_box(s1, 0.9, 5.0, 6.8, 0.36, f"{cfg['className']}「{cfg['groupName']}」小组    ·    指导教师：{cfg['teacher']}", font_size=14, bold=True, color=WHITE)
    add_text_box(s1, 0.9, 5.42, 6.8, 0.56, f"团队成员：{members_line}", font_size=12.5, color=RGBColor(226, 232, 240))
    add_text_box(s1, 0.9, 6.02, 6.8, 0.32, f"公网在线演示：{cfg.get('liveUrl', '')}", font_size=11.5, bold=True, color=RGBColor(147, 197, 253))
    add_text_box(s1, 0.9, 6.36, 6.8, 0.32, f"技术栈：Node.js 22 (零第三方依赖) + SQLite 3 (WAL) + React 18    |    {cfg['date']}", font_size=10.5, color=RGBColor(148, 163, 184))

    # 右侧：桌面端实景 + 手机端叠放预览框
    add_text_box(s1, 8.55, 0.45, 4.5, 0.32, "实测运行成效 · PC + 移动端双端适配", font_size=12.5, bold=True, color=NAVY, align=PP_ALIGN.CENTER)
    add_rect(s1, 8.58, 0.88, 4.45, 2.78, WHITE, border_color=SKY_BORDER, rounded=True)
    fit_picture_in_box(s1, SCREEN_DIR / "02-venues-schedule.png", 8.66, 0.96, 4.29, 2.62)

    # 下方左右双小图（登录公告 + 手机详情）
    add_rect(s1, 8.58, 3.86, 2.45, 1.56, WHITE, border_color=SKY_BORDER, rounded=True)
    fit_picture_in_box(s1, SCREEN_DIR / "01-login.png", 8.64, 3.92, 2.33, 1.44)
    add_text_box(s1, 8.58, 5.5, 2.45, 0.55, "14 / 14 测试通过\nQPS 2,741 · P95 21ms", font_size=11, bold=True, color=GREEN, align=PP_ALIGN.CENTER)

    # 手机真机框
    add_rect(s1, 11.2, 3.82, 1.82, 3.28, DARK_CODE, border_color=NAVY, rounded=True, radius_adj=0.08)
    add_rect(s1, 11.27, 3.94, 1.68, 3.04, WHITE, rounded=True, radius_adj=0.05)
    fit_picture_in_box(s1, SCREEN_DIR / "09-mobile-detail.png", 11.29, 3.97, 1.64, 2.98)

    add_notes(
        s1,
        "【P1 封面｜主讲：樊军政（组长）】各位老师、评委同学大家好，我们是数据科学与工程学院大数据 2 班「伍贰伍」小组，我是组长樊军政。"
        "今天我们汇报的大作业是《面向校园社团的活动场地预约与冲突管理系统》，接下来先由我介绍项目背景、系统边界与总体技术架构。"
    )

    # =====================================================
    # P2: 背景痛点与系统边界
    # =====================================================
    s2 = prs.slides.add_slide(blank)
    add_header_footer(s2, 2, "一、选题背景、业务痛点与系统边界", "聚焦高校单校区免费公共场地预约场景，以严格边界保障核心并发与状态闭环", cfg)

    # 左：4 张独立编号痛点卡
    add_text_box(s2, 0.55, 1.15, 5.95, 0.34, "传统群聊 / 人工登记四大痛点", font_size=15, bold=True, color=RED)
    pains = [
        ("01", "时间视图黑盒", "社团在群聊接龙登记，申请人看不到实时空闲时段，反复询问且易撞车"),
        ("02", "并发冲突与超卖", "管理员人工核对表格易在高峰期发生同一场地同时段重复批复"),
        ("03", "状态积压难追踪", "待审批单据长期悬空，场地临时检修停用时易遗漏通知已预约社团"),
        ("04", "缺乏统计口径", "停用时段与取消记录混为一谈，学期末无法精准核算真实场地占用率"),
    ]
    py = 1.56
    for num, pt, pd in pains:
        add_rect(s2, 0.55, py, 5.95, 1.24, WHITE, border_color=BORDER)
        add_rect(s2, 0.72, py + 0.28, 0.62, 0.68, RED_LIGHT, border_color=RGBColor(254, 202, 202), rounded=True, radius_adj=0.12)
        add_text_box(s2, 0.72, py + 0.42, 0.62, 0.4, num, font_size=16, bold=True, color=RED, align=PP_ALIGN.CENTER)
        add_text_box(s2, 1.48, py + 0.14, 4.85, 0.34, pt, font_size=14, bold=True, color=NAVY)
        add_text_box(s2, 1.48, py + 0.52, 4.85, 0.62, pd, font_size=12, color=MUTED)
        py += 1.36

    # 右：五大建设目标 + 系统边界红线卡
    add_rect(s2, 6.8, 1.18, 5.98, 4.18, WHITE, border_color=BORDER)
    add_rect(s2, 6.8, 1.18, 5.98, 0.48, BLUE_LIGHT, rounded=False)
    add_text_box(s2, 7.0, 1.25, 5.5, 0.34, "五大建设目标（G01–G05）", font_size=15, bold=True, color=BLUE)
    add_bullets(s2, 7.0, 1.82, 5.58, 3.4, [
        ("G01 自主预约与隐私脱敏", "多条件筛选并查看按日空闲，他人预约仅见占用隐藏细节"),
        ("G02 零双重占用（强一致）", "同场地同时间段严格互斥，20 并发抢占实测零重叠"),
        ("G03 审批留痕与自动流转", "8 状态生命周期全程留痕，超时自动失效释放时段"),
        ("G04 冲突智能推荐（P1）", "发生 409 冲突时输出未来 7 天满足硬约束的最多 3 方案"),
        ("G05 精准统计与一键导出", "扣减停用差集计算占用率，支持 UTF-8 CSV 报表导出"),
    ], font_size=12.8, space_after=10)

    add_rect(s2, 6.8, 5.52, 5.98, 1.38, AMBER_LIGHT, border_color=RGBColor(253, 230, 138))
    add_text_box(s2, 7.0, 5.62, 5.58, 0.3, "系统范围与工程边界约定", font_size=13, bold=True, color=AMBER)
    add_text_box(
        s2,
        7.0,
        5.96,
        5.58,
        0.85,
        "面向单校区免费场地、提前 24h–14 天、单次 1–4 小时不跨日预约；不含支付押金、校外认证、物联网门禁与周期预约；历史与审计记录底层禁止物理删除。",
        font_size=11.8,
        color=TEXT,
    )
    add_notes(
        s2,
        "【P2 痛点与边界｜主讲：樊军政（组长）】首先看背景痛点：针对社团群聊预约导致的时间黑盒、并发撞车和统计无口径问题，我们梳理了 G01 到 G05 五大目标，并明确单校区免费场地、不跨日预约的系统边界，把核心精力聚焦在强一致防重和完整状态闭环上。"
    )

    # =====================================================
    # P3: 总体架构与数据库设计
    # =====================================================
    s3 = prs.slides.add_slide(blank)
    add_header_footer(s3, 3, "二、总体技术架构与数据库硬约束建模", "零外部运行时依赖设计 · 14 张核心表 · 7 个数据库底层触发器", cfg)

    # 左：4 层架构流向图
    add_rect(s3, 0.55, 1.18, 6.1, 5.72, WHITE, border_color=BORDER)
    add_text_box(s3, 0.78, 1.32, 5.6, 0.36, "B/S 分层架构与零外部依赖技术栈", font_size=15, bold=True, color=NAVY)
    layers = [
        ("表现层  ·  React 18 + Vite 6（双端零溢出）", "门户 L1-L2-L3 三级钻取、字段级报错、ConfirmModal 二次确认", BLUE_LIGHT, BLUE),
        ("网关与鉴权层  ·  Node.js 22 HTTP / HTTPS", "scrypt 哈希、5 次 429 限流、30 分钟滑动会话、实时 RBAC 鉴权", RGBColor(238, 242, 255), RGBColor(67, 56, 202)),
        ("领域服务层  ·  9 个核心业务 Service", "预约并发引擎、7 天推荐、停用预览取消、签到、统计、通知调度", GREEN_LIGHT, GREEN),
        ("持久层  ·  SQLite 3 WAL + 7 底层触发器", "BEGIN IMMEDIATE 串行写事务 + 防重叠 / 不可篡改 / 防删硬约束", AMBER_LIGHT, AMBER),
    ]
    y = 1.82
    for idx_l, (title_l, desc_l, bg_l, fg_l) in enumerate(layers):
        add_rect(s3, 0.8, y, 5.6, 0.96, bg_l, border_color=BORDER)
        add_text_box(s3, 0.96, y + 0.1, 5.28, 0.32, title_l, font_size=13, bold=True, color=fg_l)
        add_text_box(s3, 0.96, y + 0.46, 5.28, 0.44, desc_l, font_size=11.5, color=TEXT)
        if idx_l < 3:
            add_text_box(s3, 3.25, y + 0.95, 0.7, 0.24, "▼", font_size=11, bold=True, color=MUTED, align=PP_ALIGN.CENTER)
        y += 1.24

    # 右：数据库五大域 + 7 触发器
    add_rect(s3, 6.9, 1.18, 5.88, 5.72, WHITE, border_color=BORDER)
    add_text_box(s3, 7.12, 1.32, 5.45, 0.36, "14 张核心数据表与 7 个硬约束触发器", font_size=15, bold=True, color=NAVY)
    add_bullets(s3, 7.12, 1.82, 5.45, 3.5, [
        ("防重叠占用触发器（2 个）", "occupancies BEFORE INSERT / UPDATE 强制校验 startA < endB && startB < endA，撞车即 ABORT"),
        ("历史与审计不可篡改（4 个）", "reservation_history 与 audit_logs 挂 BEFORE UPDATE / DELETE 禁止篡改触发器"),
        ("场地防物理删除保护（1 个）", "venues 存在预约或停用关联时禁止 DELETE，保障历史快照永不悬空"),
        ("幂等键与乐观锁字段", "reservations 含 UNIQUE(applicant_id, idempotency_key) 与 version 版本号"),
    ], font_size=12.5, space_after=10)

    add_rect(s3, 7.12, 5.38, 5.45, 1.32, BLUE_LIGHT, border_color=SKY_BORDER)
    add_text_box(s3, 7.28, 5.48, 5.12, 0.28, "平滑迁移设计（SQLite → PostgreSQL）", font_size=12.5, bold=True, color=BLUE)
    add_text_box(
        s3,
        7.28,
        5.82,
        5.12,
        0.78,
        "文档同步提供 PostgreSQL btree_gist 1:1 DDL：EXCLUDE USING GIST (venue_id WITH =, int8range(start_ts, end_ts, '[)') WITH &&)，可无缝迁移至生产级分布式集群。",
        font_size=11.3,
        color=TEXT,
    )
    add_notes(
        s3,
        "【P3 架构与数据库｜主讲：樊军政（组长）】总体架构上我们采用 Node.js 22 零第三方依赖后端加 React 前端，确保任何电脑都能直接启动；数据库由张林杰负责设计了 14 张表和 7 个底层触发器，做到架构简洁且约束严格。"
    )

    # =====================================================
    # P4: 核心模块 1 - 张林杰（技术负责）
    # =====================================================
    s4 = prs.slides.add_slide(blank)
    add_header_footer(s4, 4, "三、核心模块（一）：三层防重并发引擎、冲突推荐与自动结算", "负责人：张林杰（技术负责） | 文件：db.js, reservationService.js, recommendationService.js, reconcileService.js", cfg)

    # 上部：三道保险流程图（带横向连接箭头）
    boxes = [
        ("第 1 道：请求幂等去重", "前置携带 UUID idempotencyKey\nUNIQUE(applicant_id, idempotency_key)\n弱网连点 / 重放 20 次仅 1 条记录", BLUE_LIGHT, BLUE),
        ("第 2 道：排他写锁串行化", "SQLite BEGIN IMMEDIATE 写入排队\n事务内先结算到期记录（惰性兜底）\n统一校验提前量、时长与开放规则", GREEN_LIGHT, GREEN),
        ("第 3 道：数据库触发器兜底", "写入 occupancies 再次校验区间重叠\n撞车抛出 OCCUPANCY_OVERLAP 回滚\n审批 / 取消采用 version 乐观锁", RED_LIGHT, RED),
    ]
    bx = 0.55
    for idx_b, (bt, bd, bgc, fgc) in enumerate(boxes):
        add_rect(s4, bx, 1.18, 3.82, 2.08, WHITE, border_color=BORDER)
        add_rect(s4, bx, 1.18, 3.82, 0.44, bgc, rounded=False)
        add_text_box(s4, bx + 0.14, 1.24, 3.54, 0.32, bt, font_size=13.5, bold=True, color=fgc)
        add_text_box(s4, bx + 0.14, 1.72, 3.54, 1.42, bd, font_size=12, color=TEXT)
        if idx_b < 2:
            add_text_box(s4, bx + 3.84, 1.98, 0.36, 0.4, "➔", font_size=16, bold=True, color=BLUE, align=PP_ALIGN.CENTER)
        bx += 4.2

    # 下左：左闭右开 [start, end) 可视化时间轴图解
    add_rect(s4, 0.55, 3.46, 5.95, 3.44, WHITE, border_color=BORDER)
    add_text_box(s4, 0.76, 3.58, 5.5, 0.34, "左闭右开时间轴图解 [start, end)（BR03）", font_size=14.5, bold=True, color=NAVY)
    add_text_box(s4, 0.76, 3.94, 5.5, 0.28, "判定公式：startA < endB  且  startB < endA", font_size=11.5, color=MUTED)

    # 时间刻度条
    add_rect(s4, 0.85, 4.35, 5.3, 0.04, BORDER, rounded=False)
    for hx, htxt in [(0.85, "09:00"), (1.9, "10:00"), (2.95, "11:00"), (4.0, "12:00"), (5.05, "13:00"), (5.9, "14:00")]:
        add_text_box(s4, hx - 0.25, 4.42, 0.7, 0.22, htxt, font_size=9.5, color=MUTED, align=PP_ALIGN.CENTER)

    # 已有预约 10:00-12:00
    add_rect(s4, 1.9, 4.74, 2.1, 0.42, BLUE, rounded=True, radius_adj=0.1)
    add_text_box(s4, 1.9, 4.79, 2.1, 0.32, "已有占用 10:00–12:00", font_size=11, bold=True, color=WHITE, align=PP_ALIGN.CENTER)

    # 冲突预约 11:30-12:30
    add_rect(s4, 3.47, 5.30, 1.05, 0.42, RED_LIGHT, border_color=RED, rounded=True, radius_adj=0.1)
    add_text_box(s4, 3.47, 5.35, 1.05, 0.32, "11:30–12:30", font_size=10, bold=True, color=RED, align=PP_ALIGN.CENTER)
    add_text_box(s4, 4.62, 5.34, 1.75, 0.34, "✗ 重叠拦截 (409)", font_size=11, bold=True, color=RED)

    # 首尾相接 12:00-13:00
    add_rect(s4, 4.0, 5.88, 1.05, 0.42, GREEN_LIGHT, border_color=GREEN, rounded=True, radius_adj=0.1)
    add_text_box(s4, 4.0, 5.93, 1.05, 0.32, "12:00–13:00", font_size=10, bold=True, color=GREEN, align=PP_ALIGN.CENTER)
    add_text_box(s4, 5.12, 5.92, 1.25, 0.34, "✓ 首尾相接通过", font_size=11, bold=True, color=GREEN)
    add_text_box(s4, 0.76, 6.46, 5.5, 0.32, "注：10:00 < 13:00 但 12:00 < 12:00 为假，允许连续两场无缝换场（TC02 实测通过）", font_size=10.5, color=MUTED)

    # 下右：FR12 推荐 + 双保险结算
    add_rect(s4, 6.75, 3.46, 6.03, 3.44, WHITE, border_color=BORDER)
    add_text_box(s4, 6.96, 3.58, 5.6, 0.34, "冲突智能推荐（FR12）与双保险状态结算", font_size=14.5, bold=True, color=NAVY)
    add_bullets(s4, 6.96, 4.04, 5.6, 2.75, [
        ("未来 7 天 4 级排序推荐", "返回 409 时检索满足容量与设备的空闲段，按「同场地优先 → 时间偏差绝对值 → 开始时间 → 场地编号」输出前 3 方案"),
        ("推荐不预占安全原则", "推荐方案绝不锁定资源；用户点击回填提交时仍必须重走完整 FR03 校验（TC10 已验证抢占拦截）"),
        ("定时 30s + 事务惰性结算", "后台定时轮询外，每次写入或查空闲前都在事务内先结算到期 PENDING/APPROVED/CHECKED_IN，确保到期 1 秒零误批"),
    ], font_size=12.2, space_after=10)

    add_notes(
        s4,
        "【P4 核心模块一｜主讲：张林杰（约30秒，大白话极简版）】老师好，我是张林杰，主要负责防重预约、冲突推荐和状态自动结算。"
        "核心就三件事：第一，为了防止大家同时抢一个场地撞车，我们做了「防重复点击 + 排队写库 + 数据库底层拦截」三道保护，像左下角图里这样，12 点结束接 12 点开始也可以无缝衔接；"
        "第二，如果刚好撞车，系统会推荐未来 7 天里最多 3 个空余方案，只推荐不占坑，点选后再重新校验；"
        "第三，过期没审批或超时没签到的单据会自动失效释放场地。"
    )

    # =====================================================
    # P5: 核心模块 2 - 赖志鹏
    # =====================================================
    s5 = prs.slides.add_slide(blank)
    add_header_footer(s5, 5, "三、核心模块（二）：前端校园门户与双端三级钻取", "负责人：赖志鹏 | 文件：App.jsx, VenuesPage.jsx, VenueDetailPage.jsx, BookingPage.jsx, ProfilePage.jsx", cfg)

    add_framed_screenshot(s5, SCREEN_DIR / "02-venues-schedule.png", 0.55, 1.18, 4.85, 3.55, "L1 门户首页：双列场馆卡片与多条件筛选", badge="PC 端 · L1 首页")
    add_framed_screenshot(s5, SCREEN_DIR / "03-booking-recommendations.png", 5.58, 1.18, 4.85, 3.55, "L3 预约填写与冲突时 FR12 推荐方案回填", badge="PC 端 · L3 预约")

    # 右侧手机真机框
    add_rect(s5, 10.62, 1.18, 2.16, 4.08, DARK_CODE, border_color=NAVY, rounded=True, radius_adj=0.07)
    add_rect(s5, 10.70, 1.32, 2.00, 3.80, WHITE, rounded=True, radius_adj=0.04)
    fit_picture_in_box(s5, SCREEN_DIR / "09-mobile-detail.png", 10.72, 1.35, 1.96, 3.74)
    add_text_box(s5, 10.62, 5.32, 2.16, 0.3, "手机端 L2 详情 (390×844)", font_size=10, bold=True, color=NAVY, align=PP_ALIGN.CENTER)

    # 下方特性卡片
    add_rect(s5, 0.55, 4.92, 9.88, 1.98, WHITE, border_color=BORDER)
    add_bullets(s5, 0.78, 5.06, 9.45, 1.75, [
        ("双端零横向滚动适配", "Chrome 实测 PC 1366×768 全部 8 页与手机 390×844（登录/首页/详情/我的）scrollWidth 均严密贴合视口"),
        ("L1→L2→L3 三级钻取与脱敏", "场馆首页 → 详情与自适应时段网格 → 预约表单；普通申请人查看时间表仅显示「已占用」，隐藏无关社团活动细节"),
        ("交互防误操作与移动端「我的」", "错误高亮定位到字段、提交自动携带 UUID 幂等键、高危操作接入 ConfirmModal 二次确认，手机端底部 4 栏一键切换「我的」"),
    ], font_size=12, space_after=7)

    add_rect(s5, 10.62, 5.68, 2.16, 1.22, BLUE_LIGHT, border_color=SKY_BORDER)
    add_text_box(s5, 10.72, 5.78, 1.96, 1.0, "视觉规范：\n零渐变 · 零 emoji\n圆角 <= 8px\n校园海蓝规范", font_size=11.5, bold=True, color=BLUE, align=PP_ALIGN.CENTER)

    add_notes(
        s5,
        "【P5 核心模块二｜主讲：赖志鹏】大家好，我是赖志鹏，负责前端校园门户与双端交互。我们设计了「L1 场馆首页 → L2 场地详情与时段网格 → L3 预约申请」三级页面，"
        "普通同学看时间表只显示是否被占、保护他人隐私；发生冲突时右侧会直接弹出推荐方案支持一键重填，且 PC 端和手机端都实测零横向溢出。"
    )

    # =====================================================
    # P6: 核心模块 3 - 江南
    # =====================================================
    s6 = prs.slides.add_slide(blank)
    add_header_footer(s6, 6, "三、核心模块（三）：RBAC 实时鉴权、审批台与场地停用", "负责人：江南 | 文件：authService.js, venueService.js, adminService.js, ApprovalsPage.jsx, VenueManagePage.jsx", cfg)

    add_framed_screenshot(s6, SCREEN_DIR / "05-approvals.png", 0.55, 1.18, 6.0, 3.78, "场地管理员审批工作台（含本人申请不可自批提示）", badge="审批工作台")
    add_framed_screenshot(s6, SCREEN_DIR / "06-venue-manage.png", 6.78, 1.18, 6.0, 3.78, "多段开放规则配置与停用影响预览管理", badge="场地维护与停用")

    cols_p6 = [
        ("安全认证与实时鉴权", "scrypt 密码哈希 + 5 次失败 429 限流 + 30 分钟滑动会话；每请求实时查库确认角色与所管场地，权限变更立即生效。", BLUE_LIGHT, BLUE),
        ("职责隔离与乐观锁审批", "系统管理员不自动拥有审批权；双角色管理员严禁自批；审批/驳回携带 version 乐观锁，到期毫秒级即时拦截。", GREEN_LIGHT, GREEN),
        ("停用预览原子取消", "停用前先预览受影响预约清单，确认后同事务批量取消并通知，存在已签到记录拒绝普通停用；开放规则冲突列出明细。", AMBER_LIGHT, AMBER),
    ]
    cx = 0.55
    for ct, cd, cbg, cfg_c in cols_p6:
        add_rect(s6, cx, 5.12, 3.92, 1.78, WHITE, border_color=BORDER)
        add_rect(s6, cx, 5.12, 3.92, 0.4, cbg, rounded=False)
        add_text_box(s6, cx + 0.14, 5.17, 3.64, 0.3, ct, font_size=13, bold=True, color=cfg_c)
        add_text_box(s6, cx + 0.14, 5.58, 3.64, 1.22, cd, font_size=11.5, color=TEXT)
        cx += 4.15

    add_notes(
        s6,
        "【P6 核心模块三｜主讲：江南】大家好，我是江南，负责认证鉴权、审批工作台和场地停用维护。后端每次请求都实时查库校验权限，修改权限下一次请求立刻生效；"
        "双角色管理员绝不允许审批自己的申请；右图停用场地时必须先预览受影响预约，确认后同一事务取消并下发通知。"
    )

    # =====================================================
    # P7: 核心模块 4 - 樊军政（组长）
    # =====================================================
    s7 = prs.slides.add_slide(blank)
    add_header_footer(s7, 7, "三、核心模块（四）：核验签到、站内通知与统计口径", "负责人：樊军政（组长） | 文件：app.js, checkinService.js, statsService.js, notificationService.js", cfg)

    add_framed_screenshot(s7, SCREEN_DIR / "07-checkin-stats.png", 0.55, 1.18, 6.0, 3.78, "活动核验签到与标准口径使用率统计及 CSV 导出", badge="核验签到与统计")
    add_framed_screenshot(s7, SCREEN_DIR / "08-admin-audit.png", 6.78, 1.18, 6.0, 3.78, "系统管理后台、业务参数配置与不可篡改审计日志", badge="审计与通知监控")

    # 下左：占用率口径可视化条
    add_rect(s7, 0.55, 5.12, 6.0, 1.78, WHITE, border_color=BORDER)
    add_text_box(s7, 0.75, 5.22, 5.6, 0.32, "标准口径占用率计算模型（FR10 / TC12）", font_size=13.5, bold=True, color=NAVY)
    add_rect(s7, 0.75, 5.62, 5.6, 0.56, BLUE_LIGHT, border_color=SKY_BORDER, rounded=True)
    add_text_box(
        s7,
        0.85,
        5.68,
        5.4,
        0.44,
        "占用率 = Σ(区间裁剪的 已批/已签/已完成 分钟) ÷ 区间差集(开放规则 − ACTIVE 停用)",
        font_size=11.5,
        bold=True,
        color=BLUE,
        align=PP_ALIGN.CENTER,
        valign=MSO_ANCHOR.MIDDLE,
    )
    add_text_box(s7, 0.75, 6.26, 5.6, 0.54, "▪ 多段停用重叠不重复扣减；分母为 0 显“不适用”；支持一键导出 UTF-8 BOM CSV。", font_size=11.5, color=TEXT)

    # 下右：签到窗口 & 通知重试
    add_rect(s7, 6.78, 5.12, 6.0, 1.78, WHITE, border_color=BORDER)
    add_text_box(s7, 6.98, 5.22, 5.6, 0.32, "边界签到核验与通知异步解耦", font_size=13.5, bold=True, color=NAVY)
    add_bullets(s7, 6.98, 5.58, 5.6, 1.24, [
        ("双闭签到窗口 [−15m, +15m]", "两端均包含，重复签到幂等；超时 1 秒自动记 NO_SHOW 且不可补签，支持现场异常终止"),
        ("通知失败不回退业务", "消息同事务落库，投递失败记 task_logs 绝不回滚审批结果，支持按 eventKey 去重重试"),
    ], font_size=11.5, space_after=6)

    add_notes(
        s7,
        "【P7 核心模块四｜主讲：樊军政（组长）】这一部分由我负责核验签到、站内通知与使用率统计口径。"
        "签到窗口前后各 15 分钟且重复签到幂等；统计占用率严格按开放时段减去停用区间的差集做分母，分母为 0 显示不适用；站内通知就算投递失败也不会回滚审批结果，可在后台一键重试。"
    )

    # =====================================================
    # P8: 现场作品演示动线与演示账号
    # =====================================================
    s8 = prs.slides.add_slide(blank)
    add_header_footer(s8, 8, "四、现场作品演示动线与演示账号", "3 分钟闭环验证核心业务高光 · 公网地址所有人即时打开", cfg)

    steps = [
        ("Step 1", "隐私脱敏与冲突推荐", "以 student1 登录查看 V101 时间表（他人仅见“已占用”）→ 提交冲突时段触发 409 与 3 个推荐 → 一键重填提交"),
        ("Step 2", "禁止自批与审批流转", "以 dual_admin 登录审批台展示本人申请「本人申请不可自批」 → 切换 admin_a 批准/驳回并查看通知"),
        ("Step 3", "停用预览与统计导出", "在场地维护预览停用影响清单；进入签到与统计页查看占用率并一键导出标准 UTF-8 CSV 报表"),
        ("Step 4", "审计安全与测试验证", "以 sysadmin 查看不可篡改审计日志；终端执行 npm test 约 2 秒跑通 14 项验收与回归测试"),
    ]
    y = 1.18
    for idx_s, (tag_s, title_s, desc_s) in enumerate(steps):
        add_rect(s8, 0.55, y, 7.65, 1.26, WHITE, border_color=BORDER)
        add_rect(s8, 0.72, y + 0.28, 1.15, 0.68, PRIMARY, rounded=True, radius_adj=0.12)
        add_text_box(s8, 0.72, y + 0.42, 1.15, 0.4, tag_s, font_size=13.5, bold=True, color=WHITE, align=PP_ALIGN.CENTER)
        add_text_box(s8, 2.02, y + 0.14, 5.95, 0.34, title_s, font_size=14.5, bold=True, color=NAVY)
        add_text_box(s8, 2.02, y + 0.50, 5.95, 0.68, desc_s, font_size=11.8, color=MUTED)
        if idx_s < 3:
            add_text_box(s8, 1.05, y + 1.22, 0.5, 0.22, "│", font_size=10, bold=True, color=SKY_BORDER, align=PP_ALIGN.CENTER)
        y += 1.44

    add_rect(s8, 8.45, 1.18, 4.33, 4.25, WHITE, border_color=BORDER)
    add_rect(s8, 8.45, 1.18, 4.33, 0.5, NAVY, rounded=False)
    add_text_box(s8, 8.65, 1.25, 3.9, 0.36, "演示账号速查（密码 Demo@123456）", font_size=13.5, bold=True, color=WHITE)
    add_table_styled(
        s8,
        8.6,
        1.8,
        4.03,
        3.48,
        ["账号", "角色 / 权限范围"],
        [
            ["student1", "申请人（赖同学）"],
            ["student2 / 3", "申请人（越权 / 上限测试）"],
            ["admin_a", "场地管理员（V101-202, 401）"],
            ["admin_b", "场地管理员（V301-402）"],
            ["dual_admin", "双角色（自批拦截演示）"],
            ["sysadmin", "系统管理员（无审批权）"],
        ],
        col_widths=[1.35, 2.68],
        font_size=11,
    )
    add_rect(s8, 8.45, 5.62, 4.33, 1.28, BLUE_LIGHT, border_color=PRIMARY)
    add_text_box(s8, 8.65, 5.72, 3.95, 0.28, "公网在线访问地址（微信/手机直开）", font_size=12, bold=True, color=BLUE)
    add_text_box(s8, 8.65, 6.06, 3.95, 0.72, f"{cfg.get('liveUrl', '')}\n源码仓库：{cfg.get('repoUrl', '')}", font_size=10.5, color=TEXT)

    add_notes(
        s8,
        "【P8 演示动线｜主讲：樊军政引导】接下来进入现场系统演示环节，我们按照右侧演示账号依次展示冲突推荐、禁止自批、停用预览与统计导出，以及现场命令行一键跑通 14 项自动化测试。"
    )

    # =====================================================
    # P9: 自动化验收测试结果 - 张林杰（技术负责）
    # =====================================================
    s9 = prs.slides.add_slide(blank)
    add_header_footer(s9, 9, "五、自动化验收测试结果（TC01–TC12 + 回归测试）", "基于 node --test 全自动端到端验证 · 真实运行 0 失败 0 跳过", cfg)

    add_rect(s9, 0.55, 1.15, 12.23, 0.68, GREEN_LIGHT, border_color=GREEN)
    add_text_box(
        s9,
        0.75,
        1.27,
        11.8,
        0.44,
        "实测战报：npm test 共执行 14 项自动化测试套件，14 / 14 全部通过（0 Failed, 0 Skipped），总耗时 2.12 秒",
        font_size=16,
        bold=True,
        color=GREEN,
        align=PP_ALIGN.CENTER,
    )

    add_table_styled(
        s9,
        0.55,
        1.98,
        12.23,
        4.94,
        ["用例编号", "核心测试场景与边界条件验证", "实测耗时", "结果"],
        [
            ["TC01–TC02", "合规申请生成 RSV-* 编号；10:00–12:00 已占时 11:30–12:30 拒(409)，12:00–13:00 首尾相接过", "180.7 ms", "PASS"],
            ["TC03", "20 不同账号真并发抢占同一时段恰好 1 成功 19 冲突；同一幂等键并发 20 次仅 1 条记录", "525.9 ms", "PASS"],
            ["TC04", "越权读他人(403)、跨场地审批(403)、管理员自批(403)、系统管理员审批(403)；改权下次生效", "148.5 ms", "PASS"],
            ["TC05–TC06", "审批到期整点即失效(409)；批准与取消并发仅首转换成功；开场前恰 2h 可取消，晚 1s 拒绝", "257.9 ms", "PASS"],
            ["TC07", "停用预览列出未来受影响记录并批量取消通知，与并发申请零重叠；已签到预约阻断普通停用", "133.3 ms", "PASS"],
            ["TC08–TC09", "签到窗口 [-15m, +15m] 两端包含且幂等，超时 1s 记未到场；通知失败不回退业务且重试去重", "196.1 ms", "PASS"],
            ["TC10–TC11", "推荐候选被抢占后重选必须重走 FR03 校验；在线热备份 → 物理删库 → 恢复 integrity_check=ok", "135.5 ms", "PASS"],
            ["TC12+回归", "8h 开放扣 2h 停用算得 50%、0 分母显不适用；多场地统计隔离、规则重叠拦截、末位管理员保护、24:00 边界", "489.1 ms", "PASS"],
        ],
        col_widths=[1.45, 8.65, 1.15, 0.98],
        font_size=11.3,
        pass_col=3,
    )

    add_notes(
        s9,
        "【P9 验收测试｜主讲：张林杰（约20秒，极简版）】这部分是自动化验收结果。我们把需求里的全部场景写成了 14 项自动化测试，运行 npm test 两秒就能跑完，14 项全部通过、0 失败，重点验证了 20 个人同时抢一个时段只会成功 1 个，以及各种越权和边界时间都不会出错。"
    )

    # =====================================================
    # P10: NFR01 压测与 NFR05 容灾演练 - 张林杰（技术负责）
    # =====================================================
    s10 = prs.slides.add_slide(blank)
    add_header_footer(s10, 10, "六、NFR01 万级并发压测与 NFR05 容灾恢复实测", "50 场地 / 500 账号 / 10,000 预约基线 · 真实压测与物理删库演练", cfg)

    kpis = [
        ("2,741.62", "req/s 吞吐量 (QPS)", "30 秒处理 82,265 次请求", BLUE),
        ("21.31 ms", "P95 业务响应耗时", "远优于 <= 2000 ms 验收线", GREEN),
        ("0% / 0条", "非预期错误 / 重叠占用", "5xx 为 0，底层零撞车", BLUE),
        ("31 ms", "NFR05 删库恢复耗时", "VACUUM INTO + SHA-256", GREEN),
    ]
    kx = 0.55
    for val, lbl, sub, col in kpis:
        add_rect(s10, kx, 1.18, 2.9, 1.75, WHITE, border_color=BORDER)
        add_rect(s10, kx, 1.18, 2.9, 0.09, col, rounded=False)
        add_text_box(s10, kx + 0.12, 1.36, 2.66, 0.62, val, font_size=27, bold=True, color=col, align=PP_ALIGN.CENTER)
        add_text_box(s10, kx + 0.12, 2.02, 2.66, 0.32, lbl, font_size=12.5, bold=True, color=NAVY, align=PP_ALIGN.CENTER)
        add_text_box(s10, kx + 0.12, 2.38, 2.66, 0.42, sub, font_size=11, color=MUTED, align=PP_ALIGN.CENTER)
        kx += 3.11

    # 左下：响应时间对比条形图
    add_rect(s10, 0.55, 3.14, 5.25, 3.76, WHITE, border_color=BORDER)
    add_text_box(s10, 0.76, 3.26, 4.8, 0.34, "响应延迟分布 vs NFR01 验收红线（2000 ms）", font_size=13.5, bold=True, color=NAVY)
    bars = [
        ("P50 中位耗时", 17.89, "17.89 ms", GREEN, 0.25),
        ("P95 验收指标", 21.31, "21.31 ms（快约 94 倍）", BLUE, 0.30),
        ("P99 尾延迟", 25.99, "25.99 ms", PRIMARY, 0.36),
        ("NFR01 上限线", 2000.0, "2,000.00 ms", RED, 3.25),
    ]
    by = 3.78
    for label_b, _, val_txt, bar_col, bar_w in bars:
        add_text_box(s10, 0.76, by, 1.3, 0.34, label_b, font_size=11, bold=True, color=TEXT, valign=MSO_ANCHOR.MIDDLE)
        add_rect(s10, 2.12, by + 0.06, 3.35, 0.26, SLATE_LIGHT, rounded=True, radius_adj=0.2)
        add_rect(s10, 2.12, by + 0.06, bar_w, 0.26, bar_col, rounded=True, radius_adj=0.2)
        add_text_box(s10, 2.12, by + 0.36, 3.35, 0.24, val_txt, font_size=10.5, bold=True, color=bar_col)
        by += 0.72

    # 右下：非功能核对表
    add_rect(s10, 6.02, 3.14, 6.76, 3.76, WHITE, border_color=BORDER)
    add_text_box(s10, 6.22, 3.26, 6.3, 0.34, "非功能需求实测达成清单", font_size=13.5, bold=True, color=NAVY)
    add_table_styled(
        s10,
        6.22,
        3.68,
        6.36,
        3.02,
        ["指标项", "压测/演练规模与实测数据", "结论"],
        [
            ["NFR01 并发性能", "50 场地/500 账号/10,000 预约；50 并发 82,265 请求 0% 异常", "达标"],
            ["NFR02 一致性", "20 并发同槽位抢占 + 压测后全库扫描重叠占用 COUNT = 0", "达标"],
            ["NFR05 灾难恢复", "热备后删主库及 WAL/SHM，31 ms 恢复 integrity_check=ok", "达标"],
            ["NFR06/07 双端", "Chrome 实测 PC 8 页 + 手机 390×844 全部零横向溢出", "达标"],
        ],
        col_widths=[1.45, 4.11, 0.8],
        font_size=11,
    )

    add_notes(
        s10,
        "【P10 性能与备恢实测｜主讲：张林杰（约20秒，极简版）】最后看性能压测和容灾演练：我们在 50 个场地、500 个账号、1 万条预约的数据量下，用 50 并发压测了 30 秒，一共处理 8 万多次请求，每秒吞吐 2741 次、95% 请求在 21 毫秒内返回，0 错误、0 撞车；删库恢复演练也只用 31 毫秒就完整恢复并通过校验。"
    )

    # =====================================================
    # P11: 小组分工协作与工作量明细
    # =====================================================
    s11 = prs.slides.add_slide(blank)
    add_header_footer(s11, 11, "七、小组分工协作与工作量明细", "4 人均衡协同 · 模块边界清晰 · 交叉复核代码与口径", cfg)

    add_table_styled(
        s11,
        0.55,
        1.24,
        12.23,
        5.6,
        ["成员（定位）", "负责核心模块与主要工作内容", "主要交付源码 / 脚本 / 文档文件", "职责与复核"],
        [
            [
                f"{cfg['members'][0]['name']}\n({cfg['members'][0]['role']} · {cfg['members'][0]['studentId']})",
                cfg["members"][0]["modules"],
                cfg["members"][0]["files"],
                "组长统筹\n(复核全流程业务闭环)",
            ],
            [
                f"{cfg['members'][3]['name']}\n({cfg['members'][3]['role']} · {cfg['members'][3]['studentId']})",
                cfg["members"][3]["modules"],
                cfg["members"][3]["files"],
                "技术负责\n(核心引擎/测试/部署把关)",
            ],
            [
                f"{cfg['members'][1]['name']}\n({cfg['members'][1]['role']} · {cfg['members'][1]['studentId']})",
                cfg["members"][1]["modules"],
                cfg["members"][1]["files"],
                "前端主力\n(复核接口联调与兼容)",
            ],
            [
                f"{cfg['members'][2]['name']}\n({cfg['members'][2]['role']} · {cfg['members'][2]['studentId']})",
                cfg["members"][2]["modules"],
                cfg["members"][2]["files"],
                "后端安全主力\n(复核权限隔离与停用)",
            ],
        ],
        col_widths=[2.25, 4.05, 3.85, 2.08],
        font_size=10.5,
    )

    add_notes(
        s11,
        "【P11 分工与工作量｜全员展示】这是我们小组四名成员的实际模块分工与交付清单，四人工作量均衡，组长樊军政统筹进度及网关签到统计，技术负责张林杰攻关数据库、防重并发、推荐、测试与部署，赖志鹏与江南分别主攻前端门户与权限审批运维，确保每个模块互相复核。"
    )

    # =====================================================
    # P12: 致谢与 Q&A
    # =====================================================
    s12 = prs.slides.add_slide(blank)
    set_bg(s12, NAVY)
    add_rect(s12, 0, 0, 0.2, 7.5, GREEN, rounded=False)
    if CREST_IMG.exists():
        add_rect(s12, 6.06, 0.72, 1.2, 1.32, WHITE, rounded=True, radius_adj=0.1)
        s12.shapes.add_picture(str(CREST_IMG), Inches(6.16), Inches(0.81), height=Inches(1.14))

    add_text_box(s12, 1.0, 2.28, 11.33, 0.9, "感谢聆听 · 敬请各位老师批评指正", font_size=34, bold=True, color=WHITE, align=PP_ALIGN.CENTER)
    add_text_box(s12, 1.0, 3.3, 11.33, 0.55, "Q & A   答辩提问与现场技术交流", font_size=21, bold=True, color=RGBColor(147, 197, 253), align=PP_ALIGN.CENTER)

    add_rect(s12, 1.5, 4.25, 10.33, 2.15, RGBColor(16, 42, 84), border_color=RGBColor(59, 102, 168), rounded=True)
    add_text_box(
        s12,
        1.75,
        4.48,
        9.83,
        1.65,
        f"{cfg['school']} · {cfg['college']} · {cfg['className']}「{cfg['groupName']}」小组\n"
        f"成员：{'、'.join(m['name'] for m in cfg['members'])}     指导教师：{cfg['teacher']}\n"
        f"公网演示：{cfg.get('liveUrl', '')}\n"
        "注：后附技术备用页（A1 7触发器 SQL / A2 REST API 规范 / A3 8状态机矩阵），供评委随时查阅",
        font_size=14,
        color=RGBColor(226, 232, 240),
        align=PP_ALIGN.CENTER,
        line_spacing=1.35,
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

    add_rect(a1, 0.55, 1.2, 6.05, 5.7, WHITE, border_color=BORDER)
    add_rect(a1, 0.55, 1.2, 6.05, 0.48, RED_LIGHT, rounded=False)
    add_text_box(a1, 0.75, 1.27, 5.65, 0.34, "1. occupancies 防重叠触发器（INSERT / UPDATE 共 2 个）", font_size=13.5, bold=True, color=RED)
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
    add_rect(a1, 0.75, 1.84, 5.65, 3.15, DARK_CODE, border_color=NAVY)
    add_text_box(a1, 0.92, 1.98, 5.3, 2.88, sql_overlap, font_size=11.5, color=RGBColor(226, 232, 240))
    add_text_box(
        a1,
        0.75,
        5.14,
        5.65,
        1.6,
        "▪ 左闭右开语义 [start_ts, end_ts)：10:00–12:00 与 12:00–13:00 满足 12:00 < 12:00 为假，允许首尾无缝衔接。\n"
        "▪ 预约与场地停用统一落表 occupancies，从数据库底层统一封堵并发撞车。",
        font_size=11.8,
        color=MUTED,
    )

    add_rect(a1, 6.82, 1.2, 5.96, 5.7, WHITE, border_color=BORDER)
    add_rect(a1, 6.82, 1.2, 5.96, 0.48, BLUE_LIGHT, rounded=False)
    add_text_box(a1, 7.02, 1.27, 5.56, 0.34, "2. 审计 / 历史防篡改 & 场地防误删触发器（共 5 个）", font_size=13.5, bold=True, color=BLUE)
    add_bullets(a1, 7.02, 1.84, 5.56, 4.9, [
        ("trg_history_no_update / no_delete（2 个）", "挂接于 reservation_history 表，BEFORE UPDATE / DELETE 直接 RAISE(ABORT, 'RESERVATION_HISTORY_IMMUTABLE')，轨迹只追加不可改"),
        ("trg_audit_no_update / no_delete（2 个）", "挂接于 audit_logs 表，BEFORE UPDATE / DELETE 直接 RAISE(ABORT, 'AUDIT_LOG_IMMUTABLE')，保障安全审计不可抵赖"),
        ("trg_venues_no_delete_referenced（1 个）", "挂接于 venues 表，若存在关联预约或停用记录则阻断 DELETE，历史快照永不悬空"),
        ("PostgreSQL 1:1 迁移演进", "生产迁移时利用 btree_gist 扩展创建 EXCLUDE USING GIST (venue_id WITH =, int8range(start_ts, end_ts, '[)') WITH &&)"),
    ], font_size=12.2, space_after=11)
    add_notes(a1, "【附录 A1】若评委追问 SQLite 如何从底层防重与防篡改，可直接翻到本页展示 7 个触发器定义。")

    # =====================================================
    # 附录 A2: Q&A 备用页 — REST API 接口总览与状态码规范
    # =====================================================
    a2 = prs.slides.add_slide(blank)
    add_header_footer(a2, 14, "附录 A2（答辩备用）：REST API 接口总览与状态码规范", "统一 Cookie / Bearer 会话鉴权 · 携带 X-Request-Id 全链路追踪 · 脱敏错误返回", cfg, badge_text="附录 A2")

    add_table_styled(
        a2,
        0.55,
        1.18,
        12.23,
        4.52,
        ["业务域", "核心 REST 接口清单", "权限要求", "关键约束与特性"],
        [
            ["认证会话", "POST /api/auth/login, POST /api/auth/logout, GET /api/auth/me", "公开 / 已登录", "scrypt 哈希、5 次 429 限流、30 分钟滑动过期"],
            ["场地与日程", "GET /api/venues, GET /api/venues/:id, GET /api/venues/:id/schedule", "已登录用户", "普通申请人看时间表做隐私脱敏，管理员看详情"],
            ["预约与推荐", "POST /api/reservations, GET /api/reservations/my, POST /api/recommendations", "申请人 / 管理员", "UUID 幂等去重、409 冲突返回最多 3 个推荐"],
            ["审批与取消", "GET /api/reservations/approvals, POST /approve, /reject, /cancel", "所管场地管理员", "version 乐观锁、禁止自批、开场前 2h 自助取消"],
            ["场地维护", "POST /api/venues, PATCH /:id, PUT /open-rules, POST /closures(/preview|/release)", "所管场地/系统管理员", "规则冲突拦截清单、停用影响预览与原子取消"],
            ["签到与统计", "GET /api/checkins/lookup, POST /api/checkins, GET /api/stats(/export)", "所管场地管理员", "[-15m, +15m] 双闭窗口、停用差集占用率与 CSV"],
            ["通知与管理", "GET/POST /api/notifications*, GET/POST/PATCH /api/admin/users, settings, audit-logs", "本人 / 系统管理员", "站内通知已读不影响业务、末位 SYS_ADMIN 防误锁"],
        ],
        col_widths=[1.45, 5.15, 1.85, 3.78],
        font_size=10.5,
    )

    codes = [
        ("200 / 201", "成功 / 幂等命中", GREEN_LIGHT, GREEN),
        ("400", "参数或规则校验错", AMBER_LIGHT, AMBER),
        ("401", "未登录或超时", SLATE_LIGHT, TEXT),
        ("403", "越权或自批拦截", RED_LIGHT, RED),
        ("409", "时段冲突 / 版本冲突", BLUE_LIGHT, BLUE),
        ("429", "登录失败限流", RED_LIGHT, RED),
    ]
    cx = 0.55
    for code_t, desc_t, bg_c, fg_c in codes:
        add_rect(a2, cx, 5.86, 1.94, 1.0, bg_c, border_color=BORDER, rounded=True)
        add_text_box(a2, cx + 0.08, 5.96, 1.78, 0.34, code_t, font_size=14, bold=True, color=fg_c, align=PP_ALIGN.CENTER)
        add_text_box(a2, cx + 0.08, 6.34, 1.78, 0.42, desc_t, font_size=10.5, color=TEXT, align=PP_ALIGN.CENTER)
        cx += 2.06

    add_notes(a2, "【附录 A2】展示全系统 RESTful API 的分层、实时权限隔离及标准化错误码约定。")

    # =====================================================
    # 附录 A3: Q&A 备用页 — 8 状态机流转矩阵与双保险结算
    # =====================================================
    a3 = prs.slides.add_slide(blank)
    add_header_footer(a3, 15, "附录 A3（答辩备用）：预约 8 状态机完整流转与双保险结算", "占用资源态（PENDING / APPROVED / CHECKED_IN）与 5 类终态严格隔离", cfg, badge_text="附录 A3")

    add_table_styled(
        a3,
        0.55,
        1.18,
        12.23,
        4.35,
        ["当前状态", "触发条件 / 操作人", "目标状态", "occupancies 占用表动作", "关键约束条件"],
        [
            ["新建", "申请人提交预约", "PENDING（待审批）", "写入 RESERVATION 占用", "提前 24h–14d、1–4h 不跨日、<= 3 条"],
            ["PENDING", "所管场地管理员批准", "APPROVED（已批准）", "保持占用", "非本人申请、version 匹配、未过期"],
            ["PENDING", "管理员驳回 / 申请人取消 / 停用", "REJECTED / CANCELLED", "立即删除释放时段", "驳回与停用强制填写 1–200 字原因"],
            ["PENDING", "超过 min(24h, 开始前 2h)", "EXPIRED（已失效）", "立即删除释放时段", "定时 30s + 事务内惰性结算双兜底"],
            ["APPROVED", "开场前 >= 2h 取消 / 管理员取消", "CANCELLED（已取消）", "立即删除释放时段", "不足 2h 仅管理员填原因可取消"],
            ["APPROVED", "[-15m, +15m] 管理员核验签到", "CHECKED_IN（已签到）", "保持占用", "窗口两端包含，重复签到幂等返回"],
            ["APPROVED", "超过开始后 15m 未签到", "NO_SHOW（未到场）", "立即删除释放时段", "自动结算且禁止补签"],
            ["CHECKED_IN", "正常结束 / 现场异常终止", "COMPLETED / CANCELLED", "结束或终止后释放", "异常终止须管理员填原因并记审计"],
        ],
        col_widths=[1.4, 2.75, 2.35, 2.35, 3.38],
        font_size=10.5,
    )

    add_rect(a3, 0.55, 5.68, 12.23, 1.22, GREEN_LIGHT, border_color=GREEN)
    add_text_box(
        a3,
        0.75,
        5.78,
        11.83,
        1.04,
        "定时 + 惰性双保险结算机制：\n"
        "▪ 后台 scheduler 每 30 秒扫描一次到期 PENDING / APPROVED / CHECKED_IN 记录并自动结算释放时段；\n"
        "▪ 所有写入事务及空闲查询入口均先执行 reconcileExpiredStatuses(..., { inTransaction: true })，确保到期第 1 秒访问也不会读取或误批已失效记录。",
        font_size=11.8,
        color=TEXT,
    )
    add_notes(a3, "【附录 A3】完整说明 8 个业务状态之间的合法转移路径、占用表释放时机以及 30 秒定时 + 惰性结算的双重可靠性。")

    prs.save(str(OUT_PPTX))
    print(f"Generated PPTX: {OUT_PPTX}")


if __name__ == "__main__":
    main()
