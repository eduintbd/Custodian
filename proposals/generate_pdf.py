"""
Generate a professional PDF proposal from the markdown source.
Uses fpdf2 with careful formatting for tables, headings, and body text.
"""
import re
from fpdf import FPDF

class ProposalPDF(FPDF):
    def __init__(self):
        super().__init__('P', 'mm', 'A4')
        self.set_auto_page_break(True, margin=20)
        self.is_first_page = True

        # Register Unicode fonts (Segoe UI from Windows)
        fonts_dir = 'C:/Windows/Fonts'
        self.add_font('SegoeUI', '', f'{fonts_dir}/segoeui.ttf', uni=True)
        self.add_font('SegoeUI', 'B', f'{fonts_dir}/segoeuib.ttf', uni=True)
        self.add_font('SegoeUI', 'I', f'{fonts_dir}/segoeuii.ttf', uni=True)
        self.add_font('SegoeUI', 'BI', f'{fonts_dir}/segoeuiz.ttf', uni=True)

        # Colors
        self.DARK_BLUE = (27, 73, 101)    # #1b4965
        self.NAVY = (13, 27, 42)          # #0d1b2a
        self.LIGHT_BG = (247, 249, 251)   # #f7f9fb
        self.BORDER = (221, 221, 238)     # #dde
        self.TEAL = (190, 233, 232)       # #bee9e8
        self.TEXT = (26, 26, 26)          # #1a1a1a
        self.GRAY = (153, 153, 153)       # #999
        self.QUOTE_BG = (240, 247, 250)   # #f0f7fa

    def header(self):
        if not self.is_first_page and self.page_no() > 1:
            self.set_font('SegoeUI', 'I', 7)
            self.set_text_color(*self.GRAY)
            self.cell(0, 5, 'U Fintech Limited  |  Confidential', align='R')
            self.ln(2)

    def footer(self):
        if self.page_no() > 1:
            self.set_y(-15)
            self.set_font('SegoeUI', '', 7)
            self.set_text_color(*self.GRAY)
            self.cell(0, 10, f'{self.page_no()}', align='C')

    def section_title(self, title):
        self.set_font('SegoeUI', 'B', 16)
        self.set_text_color(*self.DARK_BLUE)
        self.cell(0, 10, title, new_x="LMARGIN", new_y="NEXT")
        # Underline
        self.set_draw_color(*self.TEAL)
        self.set_line_width(0.5)
        self.line(self.l_margin, self.get_y(), self.w - self.r_margin, self.get_y())
        self.ln(4)

    def sub_title(self, title):
        self.set_font('SegoeUI', 'B', 12)
        self.set_text_color(44, 62, 80)
        self.cell(0, 8, title, new_x="LMARGIN", new_y="NEXT")
        self.ln(2)

    def body_text(self, text):
        self.set_font('SegoeUI', '', 9.5)
        self.set_text_color(*self.TEXT)
        self.multi_cell(0, 5, text)
        self.ln(2)

    def bold_body(self, text):
        self.set_font('SegoeUI', 'B', 9.5)
        self.set_text_color(*self.TEXT)
        self.multi_cell(0, 5, text)
        self.ln(2)

    def bullet(self, text):
        self.set_font('SegoeUI', '', 9.5)
        self.set_text_color(*self.TEXT)
        x = self.get_x()
        self.cell(6, 5, chr(8226))
        self.multi_cell(0, 5, text)
        self.ln(1)

    def add_table(self, headers, rows):
        col_count = len(headers)
        usable = self.w - self.l_margin - self.r_margin
        col_w = usable / col_count

        # Adjust column widths for common patterns
        if col_count == 2:
            col_widths = [usable * 0.35, usable * 0.65]
        elif col_count == 3:
            col_widths = [usable * 0.22, usable * 0.40, usable * 0.38]
        else:
            col_widths = [col_w] * col_count

        # Header row
        self.set_font('SegoeUI', 'B', 8.5)
        self.set_fill_color(*self.DARK_BLUE)
        self.set_text_color(255, 255, 255)
        self.set_draw_color(*self.DARK_BLUE)
        for i, h in enumerate(headers):
            self.cell(col_widths[i], 7, h.strip(), border=1, fill=True)
        self.ln()

        # Data rows
        self.set_font('SegoeUI', '', 8.5)
        self.set_text_color(*self.TEXT)
        self.set_draw_color(*self.BORDER)

        for row_idx, row in enumerate(rows):
            if row_idx % 2 == 1:
                self.set_fill_color(*self.LIGHT_BG)
                fill = True
            else:
                self.set_fill_color(255, 255, 255)
                fill = True

            # Calculate row height
            max_lines = 1
            cell_texts = []
            for i, cell in enumerate(row):
                txt = cell.strip()
                # Clean markdown bold
                txt = txt.replace('**', '')
                cell_texts.append(txt)
                lines = max(1, len(txt) // int(col_widths[i] / 1.8) + 1)
                max_lines = max(max_lines, lines)

            row_h = max(7, max_lines * 4.5)

            # Check page break
            if self.get_y() + row_h > self.h - 25:
                self.add_page()
                # Reprint header
                self.set_font('SegoeUI', 'B', 8.5)
                self.set_fill_color(*self.DARK_BLUE)
                self.set_text_color(255, 255, 255)
                self.set_draw_color(*self.DARK_BLUE)
                for i, h in enumerate(headers):
                    self.cell(col_widths[i], 7, h.strip(), border=1, fill=True)
                self.ln()
                self.set_font('SegoeUI', '', 8.5)
                self.set_text_color(*self.TEXT)
                self.set_draw_color(*self.BORDER)
                if row_idx % 2 == 1:
                    self.set_fill_color(*self.LIGHT_BG)
                else:
                    self.set_fill_color(255, 255, 255)

            x_start = self.get_x()
            y_start = self.get_y()

            for i, txt in enumerate(cell_texts):
                self.set_xy(x_start + sum(col_widths[:i]), y_start)
                self.multi_cell(col_widths[i], 4.5, txt, border='LR', fill=fill)

            # Draw bottom border
            y_end = max(self.get_y(), y_start + row_h)
            for i in range(col_count):
                x = x_start + sum(col_widths[:i])
                # Fill any remaining space
                if self.get_y() < y_end:
                    pass
                self.line(x, y_end, x + col_widths[i], y_end)

            self.set_y(y_end)

        self.ln(4)

    def add_quote(self, text):
        self.set_fill_color(*self.QUOTE_BG)
        self.set_draw_color(*self.DARK_BLUE)
        x = self.get_x()
        y = self.get_y()
        self.set_font('SegoeUI', 'I', 10)
        self.set_text_color(44, 62, 80)
        # Draw left bar
        self.set_line_width(1)
        self.line(x, y, x, y + 12)
        self.set_x(x + 5)
        self.multi_cell(0, 6, text)
        self.set_line_width(0.2)
        self.ln(4)

    def horizontal_rule(self):
        self.set_draw_color(200, 200, 200)
        self.set_line_width(0.3)
        y = self.get_y() + 3
        self.line(self.l_margin, y, self.w - self.r_margin, y)
        self.ln(8)


def parse_table(lines):
    """Parse markdown table lines into headers and rows."""
    headers = []
    rows = []
    for i, line in enumerate(lines):
        line = line.strip()
        if not line.startswith('|'):
            continue
        cells = [c.strip() for c in line.split('|')[1:-1]]
        if i == 0:
            headers = cells
        elif all(set(c.strip()) <= set('-|: ') for c in cells):
            continue  # separator
        else:
            # Pad to match headers
            while len(cells) < len(headers):
                cells.append('')
            rows.append(cells[:len(headers)])
    return headers, rows


def build_pdf():
    pdf = ProposalPDF()

    # ==================== COVER PAGE ====================
    pdf.add_page()
    pdf.is_first_page = True
    pdf.ln(40)

    pdf.set_font('SegoeUI', 'B', 32)
    pdf.set_text_color(*pdf.DARK_BLUE)
    pdf.cell(0, 14, 'Integrated ERP', align='C', new_x="LMARGIN", new_y="NEXT")
    pdf.cell(0, 14, 'for Custodial', align='C', new_x="LMARGIN", new_y="NEXT")
    pdf.cell(0, 14, 'Operations', align='C', new_x="LMARGIN", new_y="NEXT")
    pdf.ln(8)

    pdf.set_font('SegoeUI', '', 10)
    pdf.set_text_color(80, 80, 80)
    pdf.multi_cell(0, 5.5,
        'A single, BSEC-compliant platform that runs the entire custody '
        'lifecycle \u2014 safekeeping, settlement, corporate actions, fund '
        'accounting, compliance and reporting \u2014 from one source of truth.',
        align='C')
    pdf.ln(20)

    # Cover table
    pdf.set_draw_color(*pdf.TEAL)
    pdf.set_line_width(0.8)
    y = pdf.get_y()
    pdf.line(pdf.w/2 - 40, y, pdf.w/2 + 40, y)
    pdf.ln(10)

    cover_items = [
        ('PREPARED BY', 'U Fintech Limited'),
        ('PREPARED FOR', 'BRAC Bank Limited \u2014 Board & Compliance Leadership'),
        ('FRAMEWORK', 'SEC (Custodial Services) Rules, 2003\nBSEC (Mutual Fund) Rules, 2025'),
        ('PROPOSAL DATE', 'August 2026'),
    ]
    for label, value in cover_items:
        pdf.set_font('SegoeUI', 'B', 8)
        pdf.set_text_color(*pdf.GRAY)
        pdf.cell(45, 6, label, align='R')
        pdf.set_font('SegoeUI', '', 10)
        pdf.set_text_color(*pdf.TEXT)
        pdf.cell(5, 6, '')
        pdf.multi_cell(0, 6, value)
        pdf.ln(2)

    pdf.ln(25)
    pdf.set_font('SegoeUI', 'B', 9)
    pdf.set_text_color(*pdf.DARK_BLUE)
    pdf.cell(0, 5, 'U Fintech Limited', align='C', new_x="LMARGIN", new_y="NEXT")
    pdf.set_font('SegoeUI', '', 8)
    pdf.set_text_color(*pdf.GRAY)
    pdf.cell(0, 5, 'DSE Tower, L8-148, Plot 46, Road 21, Nikunja 2, Dhaka 1229', align='C', new_x="LMARGIN", new_y="NEXT")
    pdf.cell(0, 5, 'info@uinsure.ai  |  +880 1335 187530  |  ufintech.uinsure.ai', align='C', new_x="LMARGIN", new_y="NEXT")

    pdf.is_first_page = False

    # ==================== ABOUT U FINTECH ====================
    pdf.add_page()
    pdf.section_title('About U Fintech Limited')
    pdf.body_text(
        'U Fintech Limited is an AI and IT-enabled financial-services technology company '
        'incorporated in Bangladesh (Reg. C-208712/2026). The company designs, builds and '
        'operates digital platforms across five connected verticals: Insurtech, Digital Agent '
        'Banking, IT-Enabled Services, an Online Capital Markets Platform, and Business Process '
        'Outsourcing for regulated financial institutions.')
    pdf.body_text(
        'U Fintech is sponsored by Eduint Limited, the Dhaka-based AI-driven capital-markets '
        'technology group founded by Mr. Syed Adnan Huda, CFA \u2014 former Chief Operating Officer '
        'of UCB Stock Brokerage Limited, Bangladesh\'s #1 brokerage house. Through Eduint, '
        'U Fintech inherits a production-grade software stack deployed live as Abaci Investments '
        'and Ekush AMC.')
    pdf.body_text(
        'Operationally, the company is led by Managing Director Mr. Anirban Das Gupta \u2014 a '
        '20-year veteran spanning capital markets (Managing Director, Uniroyal Securities Ltd.), '
        'banking (former Director & Audit Committee Chairman, One Bank Limited) and insurance '
        '(Sponsor Shareholder & Consultant, Protective Islami Life Insurance).')

    pdf.ln(4)
    pdf.add_table(
        ['Key Credential', 'Detail'],
        [
            ['Production codebase', 'Abaci Investments (merchant banking) and Ekush AMC (3 live funds) \u2014 already in market'],
            ['Capital-markets DNA', 'Founder spent 7 years as COO of UCB Stock Brokerage \u2014 Bangladesh\'s #1 brokerage'],
            ['Banking leadership', 'MD served as Director & Audit Committee Chairman at One Bank Limited'],
            ['DSE access', 'Signed co-onboarding partnership with UCB Stock Brokerage Limited'],
            ['Technology stack', 'React, TypeScript, PostgreSQL, Vercel \u2014 edge-rendered, row-level security'],
        ]
    )

    # ==================== THE MOMENT ====================
    pdf.add_page()
    pdf.section_title('The Moment')
    pdf.sub_title('Custody is getting more regulated, faster, and less forgiving of manual work.')
    pdf.body_text(
        'Bangladesh\'s capital market is tightening its supervisory grip while settlement cycles '
        'compress and foreign-investor servicing grows more complex. A custodian\'s obligations '
        'are now too dense \u2014 and too deadline-driven \u2014 to run reliably across spreadsheets '
        'and disconnected tools.')

    pdf.add_table(
        ['Fact', 'Implication'],
        [
            ['10th of every month', 'BSEC report due per client, across holdings, transactions & FX flows'],
            ['T+2 to T+1', 'Settlement cycle compressing, shrinking the reconciliation window'],
            ['MF Rules 2025', 'Custodian now controls fund cash \u2014 a structural shift in responsibility'],
            ['e-KYC deadline', 'BFIU digital onboarding requirements approaching enforcement'],
        ]
    )

    # ==================== REGULATORY BACKBONE ====================
    pdf.section_title('Regulatory Backbone')
    pdf.sub_title('What BSEC actually requires of a custodian')
    pdf.body_text(
        'General custody is governed by the Securities Custodial Service Rules, 2003 (as amended). '
        'Fund custody was materially reshaped by the BSEC (Mutual Fund) Rules, 2025. Our ERP '
        'is architected around both.')

    pdf.add_table(
        ['Rule', 'Requirement'],
        [
            ['Rule 12 \u2014 Segregation', 'Separate custody & BO account per client. No commingling.'],
            ['Rule 14 \u2014 Books & records', 'Per-client ledgers, securities movements, FX, copies of all reports.'],
            ['Rule 15 \u2014 Monthly reporting', 'Per-client statement to BSEC by the 10th \u2014 holdings, transactions, balances.'],
            ['Rule 4 \u2014 Income & CA', 'Collect and pass through dividends, bonus, rights, interest.'],
            ['Rule 10 \u2014 Audit & controls', 'Internal + external audit filed with BSEC; inspection readiness.'],
            ['Rule 13 & 14(3) \u2014 Contracts', 'Written agreement per client; 7-year record retention.'],
        ]
    )

    # ==================== THE 2025 SHIFT ====================
    pdf.add_page()
    pdf.section_title('The 2025 Shift')
    pdf.sub_title('Mutual Fund Rules 2025 move custodians to the centre of safeguarding')
    pdf.body_text(
        'Gazetted 12 November 2025, the BSEC (Mutual Fund) Rules, 2025 rewrote the custodian\'s '
        'mandate for collective investment schemes \u2014 driven by high-profile fund-embezzlement '
        'cases and a push for stronger, conflict-free safeguarding.')

    pdf.add_table(
        ['Change', 'Impact'],
        [
            ['Custodian controls the cash', 'Pooled-fund bank accounts now sit under the custodian; AMCs restricted to secondary-market trades only.'],
            ['Custodian \u2260 trustee', 'A bank may no longer act as both custodian and trustee for the same fund.'],
            ['Enhanced duties & fees', 'Expanded custodian responsibilities and higher fee basis.'],
            ['Depository as custodian', 'CDBL directed to obtain a custodian licence.'],
        ]
    )

    pdf.bold_body('What this means for BRAC Bank: The systems that used to sit with the AMC \u2014 fund cash control, segregation, independent oversight \u2014 now sit with the custodian. This ERP is built for exactly that shift.')

    # ==================== THE PROBLEM ====================
    pdf.ln(4)
    pdf.section_title('The Problem Today')
    pdf.sub_title('Fragmented systems turn obligations into risk.')

    problems = [
        'Manual reconciliation against CDBL BO balances, broker contract notes and clearing banks \u2014 reconciled by hand, late, and error-prone.',
        'Deadline pressure \u2014 compiling the Rule 15 monthly filing across every client from scattered sources.',
        'Corporate-action errors \u2014 missed or mis-applied dividends, bonus and rights (a suspension ground under Rule 18).',
        'Audit exposure \u2014 no single, immutable trail when BSEC inspects on 7-day (or zero) notice.',
        'Commingling risk \u2014 segregation enforced by convention rather than by the system.',
        'Scaling ceiling \u2014 headcount, not software, absorbs every new client and asset.',
    ]
    for p in problems:
        pdf.bullet(p)

    # ==================== THE SOLUTION ====================
    pdf.add_page()
    pdf.section_title('The U Fintech Solution')
    pdf.sub_title('One platform. One ledger of truth. Every obligation, built in.')
    pdf.body_text(
        'U Fintech replaces the patchwork with a single integrated ERP purpose-built for custodial '
        'operations. Client assets, transactions, income, compliance and regulatory filings all '
        'flow through one system \u2014 with segregation, audit trails and BSEC reporting enforced '
        'by design, not by discipline.')

    pdf.add_table(
        ['Principle', 'What it means'],
        [
            ['Compliance by design', 'Segregation, retention and reporting encoded into the data model \u2014 not bolted on.'],
            ['Single ledger of truth', 'Every module reads and writes the same records \u2014 no re-keying, no drift.'],
            ['Inspection-ready', 'Immutable, timestamped audit trail on every action, retrievable in seconds.'],
            ['Scales without headcount', 'New clients and assets absorbed by the platform, not by manual work.'],
        ]
    )

    # ==================== THE BREADTH ====================
    pdf.section_title('The Breadth')
    pdf.sub_title('A complete custodial ERP \u2014 twelve modules, one system')

    pdf.add_table(
        ['#', 'Module', 'Description'],
        [
            ['01', 'Custody & Safekeeping', 'Per-client segregated & beneficial-owner accounts'],
            ['02', 'Settlement & Clearing', 'T+ trade settlement, DVP/RVP, clearing'],
            ['03', 'Corporate Actions & Income', 'Dividend, bonus, rights, splits, interest'],
            ['04', 'Fund Custody & NAV', 'Fund cash control & NAV (MF Rules 2025)'],
            ['05', 'General Ledger', 'Double-entry accounting core'],
            ['06', 'Billing & Fees', 'Custody fees, invoicing, receivables'],
            ['07', 'Reconciliation Engine', 'CDBL / broker / bank auto-matching'],
            ['08', 'Regulatory Reporting', 'Rule 15 monthly filings & returns'],
            ['09', 'AML/KYC & Compliance', 'e-KYC, screening, monitoring, STR'],
            ['10', 'Client & Investor Portal', 'Self-service holdings, statements, FPI servicing'],
            ['11', 'HR & Payroll', 'Staff records, payroll, leave, attendance'],
            ['12', 'Document Management', 'Agreements, KYC packs, 7-year retention'],
        ]
    )

    # ==================== MODULES 01-04 ====================
    modules = [
        ('Module 01 \u2014 Custody & Safekeeping',
         'The heart of the mandate \u2014 every client\'s assets held in their own segregated account, provably separate and continuously reconciled against the depository.',
         ['Feature', 'Detail'],
         [
             ['Enforced segregation', 'Separate custody & BO account per client \u2014 commingling structurally impossible. (Rule 12)'],
             ['Dematerialised holdings', 'Positions mapped to each client\'s CDBL BO account.'],
             ['Multi-asset book', 'Equities, bonds, T-bills, sukuk, MF units and rights in one register.'],
             ['Real-time inventory', 'Free, pledged, blocked and lien-marked balances per client.'],
             ['Safekeeping & pledge', 'Lien, pledge and lock-in management with lifecycle tracking.'],
             ['Account transfers', 'Intra/inter-custodian BO transfers with maker-checker.'],
             ['Full position history', 'Every receipt, delivery and transfer recorded immutably.'],
             ['Holding statements', 'On-demand, point-in-time statements for any client or asset.'],
         ]),

        ('Module 02 \u2014 Settlement & Clearing',
         'Instruction to settlement, straight through \u2014 matched, authorised and settled against the exchange cycle.',
         ['Feature', 'Detail'],
         [
             ['Settlement instructions', 'Electronic SI capture, validation and matching with maker-checker.'],
             ['DVP / RVP processing', 'Delivery/receive-versus-payment against DSE/CSE settlement cycle.'],
             ['T+1 ready', 'Compressed-cycle workflows for the planned move to T+1.'],
             ['Broker & contract notes', 'Trade capture and matching before settlement.'],
             ['Failed-trade tracking', 'Automatic detection, ageing and follow-up.'],
             ['Pre-settlement checks', 'Position, limit and instruction validation before release.'],
             ['Settlement dashboard', 'Live pipeline of pending, matched, settled and failed instructions.'],
         ]),

        ('Module 03 \u2014 Corporate Actions & Income',
         'The highest-risk custodial workflow, automated end to end \u2014 entitlements calculated, collected and passed through accurately.',
         ['Feature', 'Detail'],
         [
             ['Event capture', 'Issuer declarations matched to every affected client holding.'],
             ['Mandatory & voluntary', 'Dividends, bonus, plus elective rights with client instruction capture. (Rule 4(3))'],
             ['Record-date entitlement', 'Auto-calculated per client, ending manual apportionment errors.'],
             ['Prompt pass-through', 'Income credited and notified as soon as received. (Rule 4(2))'],
             ['Tax & withholding', 'Per-client computation with statement-ready breakdowns.'],
             ['Diary & alerts', 'Corporate-action calendar with automated alerts.'],
         ]),

        ('Module 04 \u2014 Fund Custody & Cash Control',
         'Built for the Mutual Fund Rules 2025 \u2014 the custodian now holds the fund\'s cash and stands independent of the trustee.',
         ['Feature', 'Detail'],
         [
             ['Fund bank-account control', 'Custodian-operated pooled-fund accounts; only permitted flows released. (MF 2025)'],
             ['Custodian/trustee separation', 'Role segregation enforced in access & workflow. (MF 2025)'],
             ['NAV computation', 'Daily/periodic NAV with valuation, accruals and expense provisioning.'],
             ['Unit-holder register', 'Subscriptions, redemptions, unit records.'],
             ['Investment-limit checks', 'Automated exposure, concentration and mandate monitoring.'],
             ['Fee & expense oversight', 'Management fee, TER and expense control independent of AMC.'],
         ]),
    ]

    for title, desc, headers, rows in modules:
        pdf.add_page()
        pdf.section_title(title)
        pdf.body_text(desc)
        pdf.add_table(headers, rows)

    # ==================== MODULES 05-09 ====================
    pdf.add_page()
    pdf.section_title('Module 05-06 \u2014 Finance & Accounting')
    pdf.body_text('A full double-entry accounting core that shares the same ledger as custody \u2014 so the books are always in step with positions.')
    pdf.add_table(
        ['Feature', 'Detail'],
        [
            ['General Ledger', 'Double-entry core; every custodial event auto-posts with no re-keying.'],
            ['Billing & fees', 'Tiered custody-fee calculation, invoicing and receivables per client.'],
            ['Accruals & payables', 'Automated accruals, fee waterfalls and payables management.'],
            ['Financial reporting', 'Trial balance, P&L and balance sheet on demand, always current.'],
            ['Budgeting & cost centres', 'Departmental budgets and cost-centre analysis.'],
        ]
    )

    pdf.section_title('Module 07 \u2014 Reconciliation Engine')
    pdf.body_text('Automated three-way matching across the depository, brokers and banks, with every break surfaced, not buried.')
    pdf.add_table(
        ['Feature', 'Detail'],
        [
            ['Securities reconciliation', 'Internal holdings matched to CDBL BO balances daily.'],
            ['Cash reconciliation', 'Ledger cash matched to clearing/custodian-bank statements.'],
            ['Trade reconciliation', 'Contract notes matched to instructions and settled positions.'],
            ['Auto-matching rules', 'Configurable tolerances and matching logic.'],
            ['Exception workflow', 'Breaks aged, categorised and routed to owners.'],
            ['Break analytics', 'Root-cause tagging and trend analysis.'],
        ]
    )

    pdf.add_page()
    pdf.section_title('Module 08 \u2014 Regulatory Reporting')
    pdf.body_text('The deadline-driven obligation, turned into a one-click output \u2014 the monthly BSEC filing compiled from live data.')
    pdf.add_table(
        ['Feature', 'Detail'],
        [
            ['Rule 15 monthly filing', 'Per-client BSEC report compiled automatically by the 10th.'],
            ['Report library', 'Holdings, transaction, FX and ad-hoc returns from one engine.'],
            ['FX & repatriation returns', 'Inbound/outbound FX and NITA reporting for Bangladesh Bank.'],
            ['Configurable templates', 'Report formats adapt as BSEC prescribes new layouts.'],
            ['Data validation', 'Pre-submission checks catch gaps before filing.'],
            ['Board & MIS reports', 'Management dashboards and board packs from the same data.'],
        ]
    )

    pdf.section_title('Module 09 \u2014 AML/KYC & Compliance')
    pdf.body_text('Always-on monitoring and inspection-ready controls \u2014 the obligations that carry the sharpest penalties.')
    pdf.add_table(
        ['Feature', 'Detail'],
        [
            ['e-KYC onboarding', 'Digital identity verification, BFIU e-KYC ready.'],
            ['Sanctions & PEP screening', 'Watch-list and PEP screening at onboarding and ongoing.'],
            ['Transaction monitoring', 'Rule-based AML surveillance with STR reporting to BFIU.'],
            ['Immutable audit trail', 'Every action timestamped, inspection-ready on demand. (Rule 16)'],
            ['7-year retention', 'Enforced by the platform with instant retrieval. (Rule 14(3))'],
            ['Case management', 'Investigation workflow for alerts, escalations and regulator queries.'],
        ]
    )

    # ==================== MODULES 10-12 ====================
    pdf.add_page()
    pdf.section_title('Modules 10-12 \u2014 Client Servicing & Operations')
    pdf.body_text('A custodial ERP is still an ERP \u2014 the platform runs the institution as well as the custody book.')

    pdf.add_table(
        ['Module', 'Feature', 'Detail'],
        [
            ['Client Portal (10)', 'Self-service', 'Holdings, statements and instructions for institutional, fund and foreign clients.'],
            ['', 'FPI / NRB servicing', 'NITA & FC account tracking with remittance and repatriation workflows.'],
            ['', 'Statements', 'Scheduled and on-demand client statements, delivered securely online.'],
            ['HR & Payroll (11)', 'Staff management', 'Staff records, payroll, leave and attendance.'],
            ['', 'Role-based access', 'Duties mapped to permissions with maker-checker segregation.'],
            ['', 'Workflow', 'Configurable approval chains across every operation.'],
            ['Document Mgmt (12)', 'Central repository', 'Agreements, KYC packs and correspondence.'],
            ['', 'Retention', 'Every document versioned and governed to 7-year retention rule.'],
            ['', 'Notifications', 'Automated alerts on events, deadlines and actions.'],
        ]
    )

    # ==================== ARCHITECTURE ====================
    pdf.section_title('Architecture')
    pdf.sub_title('Secure by design, connected to the whole ecosystem')

    pdf.add_table(
        ['Layer', 'Detail'],
        [
            ['Deployment', 'Cloud or on-premise, sized to BRAC Bank\'s risk and data-residency posture.'],
            ['Security', 'Encryption at rest & in transit, RBAC, maker-checker, full activity logging.'],
            ['Resilience', 'Backup, recovery and business-continuity aligned to Code of Conduct.'],
            ['Integration', 'API-first connectors to CDBL, DSE/CSE, Bangladesh Bank and BFIU.'],
        ]
    )

    pdf.add_table(
        ['Component', 'Technology'],
        [
            ['Front-end', 'React, TypeScript, Tailwind \u2014 edge-rendered on Vercel'],
            ['Back-end', 'PostgreSQL with row-level security, serverless APIs'],
            ['Messaging', 'WhatsApp Business, transactional email, push notifications'],
            ['Integrations', 'CDBL BO bridge, DSE/CSE feed, NID/eKYC, BEFTN/RTGS, MFS APIs'],
        ]
    )

    pdf.body_text(
        'The platform is built on a 102-table PostgreSQL schema organised across 13 module groups '
        '\u2014 all in a single unified schema with enforced referential integrity, centralized '
        'append-only audit log, immutable position history, and trigger-enforced GL balance checks.')

    # ==================== IMPLEMENTATION ====================
    pdf.add_page()
    pdf.section_title('Implementation')
    pdf.sub_title('A phased rollout that de-risks go-live')

    pdf.add_table(
        ['Phase', 'Timeline', 'Activities'],
        [
            ['Phase 1 \u2014 Discovery & Design', 'Weeks 1\u20134', 'Process & compliance mapping; data model & chart of accounts; integration blueprint'],
            ['Phase 2 \u2014 Configure & Integrate', 'Weeks 5\u201312', 'Core custody & settlement; CDBL / bank / exchange links; reporting templates'],
            ['Phase 3 \u2014 Migrate & Test', 'Weeks 13\u201318', 'Client & position migration; parallel-run reconciliation; UAT & audit sign-off'],
            ['Phase 4 \u2014 Go-Live & Support', 'Week 19+', 'Phased cutover; staff training; SLA-backed support'],
        ]
    )

    pdf.body_text('Indicative timeline; final schedule confirmed after discovery. Parallel-run ensures no reporting gap during transition.')

    # ==================== WHY U FINTECH ====================
    pdf.ln(4)
    pdf.section_title('Why U Fintech for BRAC Bank')

    pdf.add_table(
        ['Differentiator', 'Detail'],
        [
            ['Purpose-built for BSEC custody', 'The 2003 Rules and 2025 MF Rules are the blueprint, not an afterthought.'],
            ['True ERP breadth', 'Custody, finance, compliance, HR and client servicing in one system.'],
            ['Local ecosystem fluency', 'CDBL, DSE/CSE, Bangladesh Bank and BFIU connectivity out of the box.'],
            ['Audit-ready always', 'Segregation, retention and trails enforced by the platform.'],
            ['Proven capital-markets DNA', 'Eduint platform runs live at Abaci Investments and Ekush AMC.'],
            ['Banking leadership', 'MD\'s bank directorship brings understanding of BRAC Bank\'s context.'],
            ['Partnership, not just software', 'Phased rollout with SLA-backed support and BPO-ready operations.'],
        ]
    )

    # ==================== NEXT STEPS ====================
    pdf.ln(4)
    pdf.add_quote('Compliance shouldn\'t be a monthly scramble. It should be the way the system already works.')

    pdf.ln(4)
    pdf.sub_title('Next Steps')
    pdf.bullet('Book a discovery workshop \u2014 map BRAC Bank\'s current custody workflows to the platform')
    pdf.bullet('Request a live demo \u2014 see the ERP in action with real-world custody scenarios')
    pdf.bullet('Review the technical architecture \u2014 deep-dive into the 102-table schema and integration layer')

    # ==================== CONTACT ====================
    pdf.add_page()
    pdf.section_title('Contact')

    pdf.bold_body('U Fintech Limited')
    pdf.body_text('DSE Tower, L8-148, Plot 46, Road 21, Nikunja 2, Dhaka 1229')

    pdf.add_table(
        ['Channel', 'Detail'],
        [
            ['Email', 'info@uinsure.ai'],
            ['WhatsApp', '+880 1335 187530'],
            ['Phone', '+88 01335 187530-9'],
            ['Web', 'ufintech.uinsure.ai'],
        ]
    )

    pdf.ln(4)
    pdf.sub_title('Key Contacts')
    pdf.bullet('Mr. Syed Adnan Huda, CFA \u2014 Founder & Eduint Nominee (Sponsor)')
    pdf.bullet('Mr. Anirban Das Gupta \u2014 Managing Director')
    pdf.bullet('Ms. Rahnuma Sanjana \u2014 Chairman of the Board')

    pdf.ln(20)
    pdf.horizontal_rule()
    pdf.set_font('SegoeUI', 'I', 7.5)
    pdf.set_text_color(*pdf.GRAY)
    pdf.multi_cell(0, 4,
        'This proposal is confidential and prepared exclusively for BRAC Bank Limited. '
        'The regulatory references draw from the gazetted SEC (Securities Custodial Services) Rules, 2003 '
        '(as amended) and the BSEC (Mutual Fund) Rules, 2025 (gazetted 12 Nov 2025).\n\n'
        'U Fintech Limited  |  Reg. C-208712/2026  |  uinsure.ai',
        align='C')

    # Save
    output = "proposals/BRAC-Bank-Custodian-ERP-Proposal-U-Fintech.pdf"
    pdf.output(output)
    print(f"PDF generated: {output}")
    print(f"Pages: {pdf.pages_count}")


if __name__ == "__main__":
    build_pdf()
