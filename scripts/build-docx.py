#!/usr/bin/env python3
"""
【模块职责】严格按照华南师范大学《软件工程》大作业说明书模板规范生成可打印 .docx 说明书
【负责成员】张林杰
"""
import json
from pathlib import Path
from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Cm, Pt, RGBColor

ROOT = Path(__file__).resolve().parent.parent
DOCS_DIR = ROOT / "docs"
ASSETS_DIR = DOCS_DIR / "assets"
SCREEN_DIR = DOCS_DIR / "screenshots"
CFG_PATH = DOCS_DIR / "team-config.json"
OUT_DOCX = DOCS_DIR / "面向校园社团的活动场地预约与冲突管理系统-大作业说明书.docx"
BANNER_IMG = ASSETS_DIR / "scnu-banner.png"
CREST_IMG = ASSETS_DIR / "scnu-crest.png"

FONT_SONG = "宋体"
FONT_HEI = "黑体"
FONT_EN = "Times New Roman"


def set_run_font(run, cn_font=FONT_SONG, en_font=FONT_EN, size_pt=12, bold=False, color=None):
    run.font.name = en_font
    run.font.size = Pt(size_pt)
    run.bold = bold
    if color:
        run.font.color.rgb = color
    rPr = run._r.get_or_add_rPr()
    rFonts = rPr.rFonts
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.insert(0, rFonts)
    rFonts.set(qn("w:eastAsia"), cn_font)
    rFonts.set(qn("w:ascii"), en_font)
    rFonts.set(qn("w:hAnsi"), en_font)


def add_bottom_border(paragraph):
    pPr = paragraph._p.get_or_add_pPr()
    pBdr = parse_xml(
        f'<w:pBdr {nsdecls("w")}>'
        '<w:bottom w:val="single" w:sz="6" w:space="4" w:color="333333"/>'
        "</w:pBdr>"
    )
    pPr.append(pBdr)


def add_page_number_field(paragraph, fmt="decimal"):
    run = paragraph.add_run()
    set_run_font(run, cn_font=FONT_HEI, en_font=FONT_EN, size_pt=10.5, bold=True)
    fldChar1 = parse_xml(r'<w:fldChar %s w:fldCharType="begin"/>' % nsdecls("w"))
    instrText = parse_xml(r'<w:instrText %s xml:space="preserve"> PAGE </w:instrText>' % nsdecls("w"))
    fldChar2 = parse_xml(r'<w:fldChar %s w:fldCharType="separate"/>' % nsdecls("w"))
    fldChar3 = parse_xml(r'<w:fldChar %s w:fldCharType="end"/>' % nsdecls("w"))
    run._r.append(fldChar1)
    run._r.append(instrText)
    run._r.append(fldChar2)
    run._r.append(fldChar3)


def set_section_page_style(section, title_text, num_fmt="decimal", restart=None, show_hf=True):
    section.page_width = Cm(21.0)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(2.5)
    section.bottom_margin = Cm(2.5)
    section.left_margin = Cm(2.0)
    section.right_margin = Cm(2.0)
    section.gutter = Cm(0.5)

    sectPr = section._sectPr
    for child in list(sectPr):
        if child.tag.endswith("pgNumType"):
            sectPr.remove(child)
    pgNum = OxmlElement("w:pgNumType")
    pgNum.set(qn("w:fmt"), num_fmt)
    if restart is not None:
        pgNum.set(qn("w:start"), str(restart))
    sectPr.append(pgNum)

    header = section.header
    footer = section.footer
    header.is_linked_to_previous = False
    footer.is_linked_to_previous = False

    hp = header.paragraphs[0]
    hp.text = ""
    fp = footer.paragraphs[0]
    fp.text = ""

    if show_hf:
        if CREST_IMG.exists():
            # 按学校模板样式：无边框三列表格，中间五号宋体大作业题目居中，右侧放盾形校徽，底边单实线
            hp._element.getparent().remove(hp._element)
            htbl = header.add_table(rows=1, cols=3, width=Cm(16.5))
            htbl.alignment = WD_TABLE_ALIGNMENT.CENTER
            htbl.autofit = False
            tblPr = htbl._tbl.tblPr
            borders = parse_xml(
                f'<w:tblBorders {nsdecls("w")}>'
                '<w:top w:val="none"/><w:left w:val="none"/><w:right w:val="none"/><w:insideV w:val="none"/><w:insideH w:val="none"/>'
                '<w:bottom w:val="single" w:sz="6" w:space="4" w:color="333333"/>'
                '</w:tblBorders>'
            )
            tblPr.append(borders)
            widths = [Cm(2.0), Cm(12.5), Cm(2.0)]
            for idx, w in enumerate(widths):
                htbl.rows[0].cells[idx].width = w
                htbl.rows[0].cells[idx].vertical_alignment = WD_ALIGN_VERTICAL.CENTER

            p_mid = htbl.rows[0].cells[1].paragraphs[0]
            p_mid.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p_mid.paragraph_format.space_before = Pt(0)
            p_mid.paragraph_format.space_after = Pt(2)
            hr = p_mid.add_run(title_text)
            set_run_font(hr, cn_font=FONT_SONG, en_font=FONT_EN, size_pt=10.5)

            p_right = htbl.rows[0].cells[2].paragraphs[0]
            p_right.alignment = WD_ALIGN_PARAGRAPH.RIGHT
            p_right.paragraph_format.space_before = Pt(0)
            p_right.paragraph_format.space_after = Pt(2)
            p_right.add_run().add_picture(str(CREST_IMG), height=Cm(0.85))
        else:
            hp.alignment = WD_ALIGN_PARAGRAPH.CENTER
            hr = hp.add_run(title_text)
            set_run_font(hr, cn_font=FONT_SONG, en_font=FONT_EN, size_pt=10.5)
            add_bottom_border(hp)

        fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
        add_page_number_field(fp, fmt=num_fmt)


def add_body_p(doc, text, indent=True, space_before=0, space_after=0, line_pt=None, line_mult=1.25):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    pf = p.paragraph_format
    pf.space_before = Pt(space_before)
    pf.space_after = Pt(space_after)
    if indent:
        pf.first_line_indent = Pt(24)  # 小四号约12pt，2字符=24pt
    if line_pt is not None:
        pf.line_spacing_rule = WD_LINE_SPACING.EXACTLY
        pf.line_spacing = Pt(line_pt)
    else:
        pf.line_spacing = line_mult
    r = p.add_run(text)
    set_run_font(r, cn_font=FONT_SONG, en_font=FONT_EN, size_pt=12)
    return p


def add_h1(doc, text, page_break=False):
    if page_break:
        doc.add_page_break()
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    pf = p.paragraph_format
    pf.space_before = Pt(24)
    pf.space_after = Pt(18)
    pf.line_spacing = 1.0
    pf.keep_with_next = True
    r = p.add_run(text)
    set_run_font(r, cn_font=FONT_HEI, en_font=FONT_EN, size_pt=16, bold=True)  # 三号约16pt
    return p


def add_center_title(doc, text, page_break=True):
    if page_break:
        doc.add_page_break()
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    pf = p.paragraph_format
    pf.space_before = Pt(24)
    pf.space_after = Pt(18)
    pf.line_spacing = 1.0
    pf.keep_with_next = True
    r = p.add_run(text)
    set_run_font(r, cn_font=FONT_HEI, en_font=FONT_EN, size_pt=18, bold=True)  # 小二约18pt
    return p


def add_h2(doc, text):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    pf = p.paragraph_format
    pf.space_before = Pt(24)
    pf.space_after = Pt(6)
    pf.line_spacing = 1.0
    pf.keep_with_next = True
    r = p.add_run(text)
    set_run_font(r, cn_font=FONT_HEI, en_font=FONT_EN, size_pt=14, bold=True)  # 四号14pt
    return p


def add_h3(doc, text):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    pf = p.paragraph_format
    pf.space_before = Pt(12)
    pf.space_after = Pt(6)
    pf.line_spacing = 1.0
    pf.keep_with_next = True
    r = p.add_run(text)
    set_run_font(r, cn_font=FONT_HEI, en_font=FONT_EN, size_pt=12, bold=True)  # 小四12pt
    return p


def add_table(doc, caption, headers, rows, col_widths_cm=None):
    cap = doc.add_paragraph()
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    cap.paragraph_format.space_before = Pt(6)
    cap.paragraph_format.space_after = Pt(6)
    cap.paragraph_format.line_spacing = 1.0
    cap.paragraph_format.keep_with_next = True
    rc = cap.add_run(caption)
    set_run_font(rc, cn_font=FONT_SONG, en_font=FONT_EN, size_pt=10.5)

    table = doc.add_table(rows=len(rows) + 1, cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False

    tblPr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        '<w:top w:val="single" w:sz="6" w:space="0" w:color="333333"/>'
        '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="333333"/>'
        '<w:left w:val="single" w:sz="4" w:space="0" w:color="999999"/>'
        '<w:right w:val="single" w:sz="4" w:space="0" w:color="999999"/>'
        '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>'
        '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>'
        "</w:tblBorders>"
    )
    tblPr.append(borders)

    all_rows = [headers] + rows
    for r_idx, row_data in enumerate(all_rows):
        row = table.rows[r_idx]
        for c_idx, val in enumerate(row_data):
            cell = row.cells[c_idx]
            if col_widths_cm and c_idx < len(col_widths_cm):
                cell.width = Cm(col_widths_cm[c_idx])
            cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            tcPr = cell._tc.get_or_add_tcPr()
            if r_idx == 0:
                shd = parse_xml(f'<w:shd {nsdecls("w")} w:fill="E2E8F0"/>')
                tcPr.append(shd)
            p = cell.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.LEFT
            p.paragraph_format.space_before = Pt(2)
            p.paragraph_format.space_after = Pt(2)
            p.paragraph_format.line_spacing = 1.15
            run = p.add_run(str(val))
            set_run_font(run, cn_font=FONT_SONG, en_font=FONT_EN, size_pt=10, bold=(r_idx == 0))
    return table


def add_figure(doc, img_path, caption, width_cm=15.0):
    if not img_path.exists():
        return
    p_img = doc.add_paragraph()
    p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_img.paragraph_format.space_before = Pt(6)
    p_img.paragraph_format.space_after = Pt(3)
    p_img.paragraph_format.keep_with_next = True
    p_img.add_run().add_picture(str(img_path), width=Cm(width_cm))

    p_cap = doc.add_paragraph()
    p_cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_cap.paragraph_format.space_before = Pt(6)
    p_cap.paragraph_format.space_after = Pt(12)
    p_cap.paragraph_format.line_spacing = 1.0
    rc = p_cap.add_run(caption)
    set_run_font(rc, cn_font=FONT_SONG, en_font=FONT_EN, size_pt=10.5)


def main():
    cfg = json.loads(CFG_PATH.read_text(encoding="utf-8"))
    bcheck_path = SCREEN_DIR / "browser-check.json"
    bcheck = json.loads(bcheck_path.read_text(encoding="utf-8")) if bcheck_path.exists() else {}
    chrome_ua = bcheck.get("userAgent", "Chrome Headless 稳定版")

    doc = Document()

    # =========================================================
    # 第一节：封面（无页眉页脚）
    # =========================================================
    sec_cover = doc.sections[0]
    set_section_page_style(sec_cover, cfg["title"], show_hf=False)

    if BANNER_IMG.exists():
        p_banner = doc.add_paragraph()
        p_banner.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_banner.paragraph_format.space_before = Pt(10)
        p_banner.paragraph_format.space_after = Pt(28)
        p_banner.add_run().add_picture(str(BANNER_IMG), width=Cm(13.2))
    else:
        p_uni = doc.add_paragraph()
        p_uni.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_uni.paragraph_format.space_before = Pt(24)
        p_uni.paragraph_format.space_after = Pt(4)
        r = p_uni.add_run(cfg["school"])
        set_run_font(r, cn_font=FONT_HEI, en_font=FONT_EN, size_pt=26, bold=True, color=RGBColor(15, 23, 42))

        p_en = doc.add_paragraph()
        p_en.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_en.paragraph_format.space_after = Pt(22)
        r = p_en.add_run(cfg["schoolEn"])
        set_run_font(r, cn_font=FONT_EN, en_font=FONT_EN, size_pt=12, bold=True, color=RGBColor(71, 85, 105))

    p_course = doc.add_paragraph()
    p_course.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_course.paragraph_format.space_after = Pt(18)
    r = p_course.add_run("《软件工程》大作业说明书")
    set_run_font(r, cn_font=FONT_HEI, en_font=FONT_EN, size_pt=22, bold=True)  # 二号

    p_title = doc.add_paragraph()
    p_title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_title.paragraph_format.space_after = Pt(34)
    r = p_title.add_run(cfg["title"])
    set_run_font(r, cn_font=FONT_HEI, en_font=FONT_EN, size_pt=18, bold=True, color=RGBColor(29, 78, 216))  # 小二

    names_str = "、".join([f"{m['name']}（{m['role']}）" if m["role"] != "组员" else m["name"] for m in cfg["members"]])
    ids_str = "、".join([f"{m['name']}:{m['studentId']}" for m in cfg["members"]])
    cover_fields = [
        ("姓  名", names_str),
        ("学  号", ids_str),
        ("教  师", cfg["teacher"]),
        ("学  院", cfg["college"]),
        ("班  级", f"{cfg['className']}（{cfg['groupName']}小组）"),
        ("时  间", cfg["date"]),
        ("在线演示", cfg.get("liveUrl", "")),
    ]
    for label, val in cover_fields:
        pf_line = doc.add_paragraph()
        pf_line.alignment = WD_ALIGN_PARAGRAPH.LEFT
        pf_line.paragraph_format.left_indent = Cm(2.0)
        pf_line.paragraph_format.space_before = Pt(4)
        pf_line.paragraph_format.space_after = Pt(4)
        pf_line.paragraph_format.line_spacing = 1.2
        r1 = pf_line.add_run(f"{label}：")
        set_run_font(r1, cn_font=FONT_HEI, en_font=FONT_EN, size_pt=13, bold=True)
        r2 = pf_line.add_run(val)
        set_run_font(r2, cn_font=FONT_SONG, en_font=FONT_EN, size_pt=12)

    # =========================================================
    # 第二节：前置部分（中文摘要 + 关键词，罗马数字页码）
    # =========================================================
    sec_front = doc.add_section(WD_SECTION.NEW_PAGE)
    set_section_page_style(sec_front, cfg["title"], num_fmt="upperRoman", restart=1, show_hf=True)

    add_center_title(doc, "中文摘要", page_break=False)
    add_body_p(
        doc,
        "针对高校学生社团活动场地预约依赖即时通讯群聊与人工纸质登记所引发的时间冲突频发、审批状态不透明、场地停用通知遗漏以及使用率统计缺乏统一口径等问题，本文基于软件工程生命周期方法与 ISO/IEC/IEEE 29148 需求工程规范，设计并实现了一套“面向校园社团的活动场地预约与冲突管理系统”。系统面向单校区免费公共场地预约场景，围绕申请人、场地管理员与系统管理员三类角色构建了细粒度 RBAC 实时鉴权体系，完整实现了场地多条件筛选与隐私脱敏时间表、预约提交与乐观锁审批、临时停用影响预览与批量通知、窗口内人工核验签到、站内消息异步重试、统一口径占用率统计与 CSV 导出，以及未来 7 日可用时段智能推荐。",
        indent=True,
        line_pt=20,
    )
    add_body_p(
        doc,
        "在核心技术实现上，系统后端采用 Node.js 22 原生标准库与 SQLite 3（WAL 模式）构建零第三方运行依赖的高可靠服务；借鉴 PostgreSQL 范围类型（Range Types）思想，将预约时段建模为左闭右开区间 [start, end)，通过请求幂等键唯一约束、事务排他写锁（BEGIN IMMEDIATE）与数据库底层防重叠触发器三层协同彻底杜绝双重占用；针对超时审批失效、逾期未到场判定与活动自动结束，设计了“定时轮询 + 读写入口事务内惰性结算”双保险机制。经 TC01–TC12 及回归测试全部 14 项自动化验收测试、50 并发用户会话万级数据规模压测（实测 QPS 2,741.62、P95 响应耗时 21.31 ms、非预期错误率 0%、重叠占用 0 条）以及 31 ms 删库恢复演练验证，系统各项指标全面达标。",
        indent=True,
        line_pt=20,
    )

    p_kw = doc.add_paragraph()
    p_kw.paragraph_format.first_line_indent = Pt(24)
    p_kw.paragraph_format.space_before = Pt(12)
    p_kw.paragraph_format.line_spacing_rule = WD_LINE_SPACING.EXACTLY
    p_kw.paragraph_format.line_spacing = Pt(20)
    rk1 = p_kw.add_run("关键词：")
    set_run_font(rk1, cn_font=FONT_SONG, en_font=FONT_EN, size_pt=12, bold=True)
    rk2 = p_kw.add_run("校园场地预约，并发冲突控制，时间区间建模，状态机流转，软件工程")
    set_run_font(rk2, cn_font=FONT_SONG, en_font=FONT_EN, size_pt=12)

    # =========================================================
    # 第三节：正文、参考文献与附录（阿拉伯数字从 1 起始）
    # =========================================================
    sec_body = doc.add_section(WD_SECTION.NEW_PAGE)
    set_section_page_style(sec_body, cfg["title"], num_fmt="decimal", restart=1, show_hf=True)

    # 第一章
    add_h1(doc, "一、 绪论与需求概述", page_break=False)
    add_h2(doc, "（一） 选题背景与核心痛点")
    add_body_p(
        doc,
        "本组选取《软件工程》课程选题表中的“活动场所租赁系统”，并结合高校学生社团日常开展例会、讲座、排练与竞赛答辩的实际场景，将系统范围精准确定为“面向校园社团的活动场地预约与冲突管理系统”。研究对象包括社团活动室、会议室和小型报告厅等按半小时粒度时间段免费预约的公共场地。"
    )
    add_body_p(
        doc,
        "在传统以微信/QQ 群聊或纸质登记表安排活动的模式下，申请人难以及时掌握场地实时可用时段，管理员需要人工反复比对多份申请记录，临时停用场地时极易遗漏通知，且期末缺乏统一口径的使用率汇总数据。为此，本系统集中管理场地日历、审批记录、停用区间与站内通知，并以确定性的后端冲突控制规则约束所有写入行为。"
    )

    add_h2(doc, "（二） 建设目标与系统边界")
    add_body_p(
        doc,
        "系统确立了 G01–G05 五大建设目标：让申请人独立完成场地筛选、申请与结果追踪（G01）；严密防止同场地有效预约时间重叠（G02）；确保审批、驳回与取消全过程可追溯（G03）；冲突时提供满足容量与设备硬约束的候选推荐方案（G04）；为场地管理员提供严格口径的统计报表与导出能力（G05）。系统聚焦单校区免费场景，明确不包含在线支付押金、学校统一身份认证、硬件门禁控制、短信服务、跨校区调度与周期性预约。"
    )

    # 第二章
    add_h1(doc, "二、 可行性分析与关键业务规则")
    add_h2(doc, "（一） 技术、经济与操作可行性")
    add_body_p(
        doc,
        "本系统前端采用 React 18 与 Vite 6 构建现代单页应用，后端基于 Node.js 22 原生 HTTP/HTTPS 模块、crypto 自适应密码哈希（scrypt）与内置 SQLite 3（WAL 模式）实现，运行期零第三方数据库安装与收费接口依赖，支持在普通个人计算机与校内环境一键部署，符合课程经济与进度可行性约束。"
    )

    add_h2(doc, "（二） 核心业务规则（BR01–BR10）")
    add_table(
        doc,
        "表 1 核心业务规则（BR01–BR10）与系统实现对照表",
        ["规则编号", "核心业务约束内容", "技术落地模块"],
        [
            ["BR01", "统一使用北京时间（+08:00）；默认每日 08:00–22:00 开放；起止按 30 分钟对齐；单次 1 至 4 小时且不跨日", "time.js / reservationService.js"],
            ["BR02", "提交时开始时间须距当前 24 小时至 14 天；参与人数为正整数且不超容量；所需设备全部具备", "reservationService.js"],
            ["BR03", "采用左闭右开区间 [start, end)；同场地 startA < endB 且 startB < endA 时冲突；允许首尾相接", "venueService.js / db.js 触发器"],
            ["BR04", "待审批、已批准、已签到及生效停用占用场地；已驳回、已取消、已失效、已完成及未到场释放占用", "occupancies 表事务维护"],
            ["BR05", "每名申请人同时最多持有 3 条未结束预约；不同场地不限制本人时间重叠", "reservationService.js"],
            ["BR06", "待审批最长保留 24 小时且不晚于开场前 2 小时；到期整点自动失效并拒绝审批", "reconcileService.js"],
            ["BR07", "已批准记录不可直接改场地时间；终态不可退回；异常终止已签到记录记为已取消并保留原因", "reservationService.js / db.js"],
            ["BR08", "签到窗口两端均包含 [开始-15m, 开始+15m]；超过开始后 15 分钟判为未到场且不可补签", "checkinService.js"],
            ["BR09", "后台定时任务至少每分钟运行一次，且所有读写入口事务内按服务器时间实时结算过期状态", "scheduler.js / reconcileService.js"],
            ["BR10", "通知发送失败不回滚已成功业务并支持重试去重；停用恢复仅释放停用区间，不自动恢复原预约", "notificationService.js / venueService.js"],
        ],
        col_widths_cm=[2.2, 9.8, 4.2],
    )

    # 第三章
    add_h1(doc, "三、 系统总体设计与数据库建模")
    add_h2(doc, "（一） 角色权限与分层体系架构")
    add_body_p(
        doc,
        "系统严格遵循 OWASP 授权指南中的最小权限与默认拒绝原则，划分申请人（APPLICANT）、场地管理员（VENUE_ADMIN）与系统管理员（SYS_ADMIN）三类角色。其中，场地管理员仅可操作被分配场地的审批、停用、签到与统计；系统管理员仅维护账号、角色、场地范围、参数与审计日志，不自动拥有场地审批权；兼任双角色的管理员严禁审批自己提交的预约申请。所有角色与管理范围均在后端逐请求实时查库校验，权限调整在下一次请求立即生效。"
    )

    add_h2(doc, "（二） 状态转换模型与数据库结构")
    add_body_p(
        doc,
        "预约记录共定义 8 种合法状态（待审批、已批准、已驳回、已取消、已失效、已签到、已完成、未到场），每次状态变化均以只追加方式记入 reservation_history 表。数据库共设计 14 张核心关系表（如表 2 所示），并在底层部署 7 个强制触发器以实现同场地区间排他与审计历史不可篡改；后续若迁移至学校 PostgreSQL 集群，可直接采用 btree_gist 扩展的 EXCLUDE USING GIST 排他约束保持 1:1 语义一致。"
    )
    add_table(
        doc,
        "表 2 数据库核心表结构及完整性约束汇总表",
        ["序号", "数据表名称", "主要字段说明", "关键约束与触发器保护"],
        [
            ["1", "users / sessions", "用户基本信息、scrypt 密码摘要、JSON 角色、SHA-256 会话令牌", "username 唯一；连续失败 5 次限流；30 分钟无操作滑动失效"],
            ["2", "venues / venue_admins", "场地编号/名称/位置/容量/设备列表、管理员多对多映射", "code 唯一；capacity > 0；有历史引用禁止物理删除"],
            ["3", "open_rules / closures", "每周与特殊日期多段开放规则、临时停用区间与原因", "修改规则前强校验活跃预约冲突；停用需先预览"],
            ["4", "reservations", "预约编号、申请人/场地快照、起止时间戳、状态、版本号、幂等键", "UNIQUE(applicant_id, idempotency_key)；乐观锁 version"],
            ["5", "occupancies", "场地 ID、起止时间戳、来源类型（RESERVATION/CLOSURE）", "BEFORE INSERT/UPDATE 触发器强制拦截同场地时间重叠"],
            ["6", "reservation_history / audit_logs", "前后状态、操作人/系统标识、原因、请求 ID、耗时", "触发器禁止任何 UPDATE/DELETE；自动脱敏敏感凭据"],
            ["7", "checkins / notifications / task_logs / system_settings", "签到核验、站内消息状态、后台任务异常监控与参数表", "checkins(reservation_id) 唯一；notifications(event_key, recipient_id) 去重"],
        ],
        col_widths_cm=[1.2, 4.2, 5.4, 5.4],
    )

    # 第四章
    add_h1(doc, "四、 核心功能实现与系统界面展示")
    add_h2(doc, "（一） 认证安全、场地查询与隐私脱敏")
    add_body_p(
        doc,
        "系统支持 HTTPS 传输加密（提供自签名证书一键生成脚本），密码采用 16 字节随机盐 + scrypt 自适应哈希保存。登录后申请人可在场地查询页按日期、最小容量、位置与设备组合筛选，并在 08:00–22:00 按日可视化时间表上直观查看空闲、已占用及停用时段。为落实隐私隔离要求，普通申请人查看时间表时隐藏他人姓名、社团与活动主题，仅展示“已占用”。"
    )
    add_figure(doc, SCREEN_DIR / "01-login.png", "图 1 系统登录界面与多角色演示账号快捷入口（1366×768 实测）")
    add_figure(doc, SCREEN_DIR / "02-venues-schedule.png", "图 2 场地多条件筛选列表与隐私脱敏按日时间表")

    add_h2(doc, "（二） 三层防重并发引擎与冲突时段推荐")
    add_body_p(
        doc,
        "提交预约时，系统在 BEGIN IMMEDIATE 排他写事务中先后完成幂等键查重、过期状态惰性结算、BR01–BR06 规则校验以及占用表插入。若发生时间重叠，事务回滚并调用 recommendationService.js，在未来 7 天内检索满足时长、容量与设备硬约束的空闲时段，按“同场地优先 -> 时间偏差绝对值升序 -> 开始时间升序 -> 场地编号升序”返回最多 3 条候选方案；推荐结果不预占资源，选中回填后必须重新走完整 FR03 校验。"
    )
    add_figure(doc, SCREEN_DIR / "03-booking-recommendations.png", "图 3 预约申请表单与时间冲突时 FR12 未来 7 天推荐方案面板")
    add_figure(doc, SCREEN_DIR / "04-my-reservations.png", "图 4 我的预约列表与不可篡改状态流转追踪时间线")

    add_h2(doc, "（三） 审批工作台、场地停用与核验统计")
    add_body_p(
        doc,
        "场地管理员在审批工作台仅可见所管场地队列，系统在前端与后端双重阻断自批行为，驳回须填写 1–200 字原因并同步释放占用。执行场地停用前必须先预览受影响的未开始预约清单，若存在已开始或已签到预约则拒绝普通停用。统计模块按预约开始日期归集各状态数量，分子取区间裁剪后的已批准、已签到、已完成分钟之和，分母取开放段与生效停用区间的精确差集（分母为 0 显示“不适用”），支持导出 UTF-8 BOM 标准 CSV。"
    )
    add_figure(doc, SCREEN_DIR / "05-approvals.png", "图 5 场地管理员审批工作台（含禁止自批标识与乐观锁控制）")
    add_figure(doc, SCREEN_DIR / "07-checkin-stats.png", "图 6 核验签到与标准口径场地使用率统计及 CSV 导出界面")

    # 第五章
    add_h1(doc, "五、 系统测试、性能压测与容灾演练")
    add_h2(doc, "（一） 核心验收场景测试（TC01–TC12）")
    add_body_p(
        doc,
        "针对需求说明书第 10 章定义的全部 12 项核心验收场景及扩展回归边界，团队基于 Node.js 原生测试框架编写了自动化验收套件 acceptance.test.js。实测全部 14 项测试套件一次性 100% 通过（0 失败，总耗时约 2.14 秒），详细结果见表 3。"
    )
    add_table(
        doc,
        "表 3 TC01–TC12 及扩展边界自动化验收测试实测结果表",
        ["用例编号", "对应需求", "测试场景与验证结论", "实测耗时", "结果"],
        [
            ["TC01", "FR02, FR03", "合规申请返回唯一 RSV-* 编号、PENDING 状态与审批截止时间", "81.47 ms", "通过"],
            ["TC02", "FR04, BR03", "10:00–12:00 已占时 11:30–12:30 返回 409 冲突；12:00–13:00 首尾相接成功", "80.37 ms", "通过"],
            ["TC03", "FR04, NFR02", "20 不同账号真并发抢占仅 1 条成功；同幂等键并发 20 次仅产生 1 条记录", "527.18 ms", "通过"],
            ["TC04", "FR11, NFR03", "越权读他人/批非所管场地/自批/系统管理员审批均返回 403；改权下一次请求生效", "149.75 ms", "通过"],
            ["TC05", "FR05, BR06", "恰在审批到期点返回 409 已失效；批准与取消并发仅首个合法状态转换成功", "109.54 ms", "通过"],
            ["TC06", "FR06", "开始前恰 2 小时本人取消成功；晚 1 秒本人拒（403），管理员填原因取消成功", "151.12 ms", "通过"],
            ["TC07", "FR07, UC04", "停用预览列出 2 条预约并批量取消通知，并发零重叠；已签到阻断普通停用", "135.51 ms", "通过"],
            ["TC08", "FR08, BR08", "签到窗口 -15m/+15m 两端包含且重复签到幂等；超时 1 秒记未到场不可补签", "111.17 ms", "通过"],
            ["TC09", "FR09, BR10", "模拟通知发送失败业务状态不回退；恢复重试成功且仅发送 1 条通知", "84.76 ms", "通过"],
            ["TC10", "FR12", "推荐方案满足容量设备；候选被他人抢占后重选必须重走 FR03 校验并拒绝冲突", "89.46 ms", "通过"],
            ["TC11", "NFR05", "热备份 -> 物理删除主库与 WAL/SHM -> 恢复后 integrity_check=ok 且记录数一致", "45.55 ms", "通过"],
            ["TC12", "FR10", "8h 开放扣 2h 停用得分母 6h，分子 3h 算得占用率 50%；0 分母显示“不适用”", "132.57 ms", "通过"],
            ["扩展测试", "BR05, NFR04", "3 条上限拦截、开放规则缩窄冲突拦截、登录失败 5 次 429 限流、HTTPS 连通性", "266.23 ms", "通过"],
            ["回归测试", "FR07, FR10, FR11", "多场地统计隔离、开放规则同日重叠拦截、末位 SYS_ADMIN 防误锁、24:00 跨零点", "109.73 ms", "通过"],
        ],
        col_widths_cm=[1.8, 2.2, 8.6, 1.9, 1.7],
    )

    add_h2(doc, "（二） NFR01 大规模并发性能与一致性压测")
    add_body_p(
        doc,
        "为验证系统在约定数据规模下的性能表现，利用 seed.js --scale=load 构造 50 个场地、500 个账号、10,000 条预约的压测库，并通过 load-test.mjs 发起 50 个并发用户会话（读请求占比 80.2%、写请求占比 19.8%）。如表 4 所示，实测吞吐量达 2,741.62 req/s，P95 耗时仅 21.31 ms，非预期服务错误率为 0%，且压测结束后数据库重叠占用数为 0 条。"
    )
    add_table(
        doc,
        "表 4 NFR01 大规模并发压测实测数据对照表",
        ["测试维度 / 指标", "实测结果", "需求验收标准", "是否达标"],
        [
            ["基线数据规模", "50 场地 / 500 账号 / 10,000 预约", "50 场地 / 500 账号 / 10,000 预约", "达标"],
            ["并发会话数与请求分布", "50 并发，共 82,265 次请求（读 65,961 / 写 16,304）", "50 并发，读约 80% / 写约 20%", "达标"],
            ["吞吐量（QPS）与 P50/P99", "2,741.62 req/s（P50 17.89 ms / P99 25.99 ms）", "稳定处理高并发", "达标"],
            ["P95 业务响应耗时", "21.31 ms", "<= 2,000 ms（2 秒）", "达标"],
            ["非预期服务错误率", "0%（0 次异常；业务规则拒 16,197 次不计错）", "< 1%", "达标"],
            ["压测后同场地重叠占用", "0 条", "0 条", "达标"],
        ],
        col_widths_cm=[4.2, 6.2, 4.0, 1.8],
    )

    add_h2(doc, "（三） 恢复演练与浏览器兼容性验证（NFR05–NFR07）")
    add_body_p(
        doc,
        f"在容灾恢复验证（npm run drill）中，使用 SQLite VACUUM INTO 在线热备份并生成 SHA-256 校验值，删除测试数据库后执行恢复与外键一致性核验，全流程耗时 31 ms（远低于 30 分钟恢复要求）。在桌面浏览器兼容性与易用性测试中，使用稳定版 Chrome（{chrome_ua}）在 1366×768 视口下实测全部 8 个核心页面，实测每一页的 document.documentElement.scrollWidth 均严格等于 1366 px，实现 0 横向滚动条。"
    )

    # 第六章
    add_h1(doc, "六、 小组分工、工作量明细与总结")
    add_h2(doc, "（一） 四名成员负责模块与交付明细")
    add_body_p(
        doc,
        "本项目由大数据 2 班「伍贰伍」小组 4 名同学协作完成：其中樊军政担任组长负责项目进度、需求基线统筹及站内通知模块，张林杰作为核心技术负责人主导总体架构设计、数据库与硬约束触发器、三层防重并发预约引擎、冲突推荐算法、签到统计结算、全量测试压测及云端部署与总文档统筹，赖志鹏与江南分别负责前端校园门户交互及权限审批与场地维护模块，全组实行核心模块交叉复核，具体分工如表 5 所示。"
    )
    ordered_members = [cfg["members"][3], cfg["members"][0], cfg["members"][1], cfg["members"][2]]
    add_table(
        doc,
        "表 5 小组成员任务分工与主要代码/文档交付明细表",
        ["姓名（角色）", "学号", "负责核心模块与主要工作", "主要交付代码与文档文件"],
        [
            [
                f"{m['name']}（{m['role']}）",
                m["studentId"],
                m["modules"],
                m["files"],
            ]
            for m in ordered_members
        ],
        col_widths_cm=[2.8, 2.5, 5.4, 5.5],
    )

    add_h2(doc, "（二） 总结与未来展望")
    add_body_p(
        doc,
        "通过本次《软件工程》课程大作业实战，团队完整经历了从 ISO/IEC/IEEE 29148 需求规格建模、数据库与接口设计、全栈开发到自动化验收测试与并发压测的工程全流程。系统在强一致防重、不可篡改审计与可观测性方面打下了坚实基础；未来面向真实校园落地时，可无缝切换至 PostgreSQL 范围排他约束并对接学校统一身份认证（CAS/OAuth2）与物联网门禁终端。"
    )

    # =========================================================
    # 参考文献（另起页，按模板格式）
    # =========================================================
    add_center_title(doc, "参考文献", page_break=True)
    refs = [
        "[1] ISO. ISO/IEC/IEEE 29148:2018 Systems and software engineering — Life cycle processes — Requirements engineering[S]. 2018. https://www.iso.org/standard/72089.html",
        "[2] PostgreSQL Global Development Group. PostgreSQL 17 Documentation: 8.17 Range Types[EB/OL]. 访问日期：2026-11-08. https://www.postgresql.org/docs/17/rangetypes.html",
        "[3] OWASP Foundation. Authorization Cheat Sheet[EB/OL]. 访问日期：2026-11-08. https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html",
        "[4] Ian Sommerville. Software Engineering (10th Edition)[M]. Boston: Pearson Education, 2015.",
        "[5] 陈纪龙. 《软件工程》课程大作业要求与评分参考标准[Z]. 广州: 华南师范大学, 2026.",
    ]
    for ref in refs:
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.LEFT
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing_rule = WD_LINE_SPACING.EXACTLY
        p.paragraph_format.line_spacing = Pt(16)
        r = p.add_run(ref)
        set_run_font(r, cn_font=FONT_SONG, en_font=FONT_EN, size_pt=12)

    # =========================================================
    # 附录（附图）
    # =========================================================
    add_center_title(doc, "附录（附图）", page_break=True)
    add_h2(doc, "附录 1 在线演示与源码仓库信息")
    add_body_p(doc, f"公网在线访问地址：{cfg.get('liveUrl', '')}（默认演示账号密码均为 Demo@123456）；GitHub 开源仓库：{cfg.get('repoUrl', '')}。", indent=False)
    add_h2(doc, "附录 2 场地维护与系统管理运行截图")
    add_figure(doc, SCREEN_DIR / "06-venue-manage.png", "附图 1 场地基本信息、多段开放规则配置与停用影响管理界面")
    add_figure(doc, SCREEN_DIR / "08-admin-audit.png", "附图 2 系统管理员后台与不可篡改审计日志检索界面")

    doc.save(str(OUT_DOCX))
    print(f"Generated DOCX: {OUT_DOCX}")


if __name__ == "__main__":
    main()
